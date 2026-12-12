CREATE OR REPLACE FUNCTION public.part_request_ticket_flags(_service_id text)
RETURNS TABLE(managed boolean, waiting boolean, ordered boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT count(*) > 0,
   coalesce(bool_or(status IN ('Requested','For Ordering','Ordering','Received')), false),
   coalesce(bool_or(status = 'Ordered'), false)
 FROM public.part_requests WHERE service_id = _service_id AND kind = 'request';
$$;
REVOKE ALL ON FUNCTION public.part_request_ticket_flags(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.services_request_flags_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f record;
BEGIN
 SELECT * INTO f FROM public.part_request_ticket_flags(NEW.service_id);
 IF f.managed THEN
   IF public.parts_locked_status(NEW.status::text) THEN
     NEW.waiting_for_parts := false; NEW.parts_ordered := false;
   ELSE
     NEW.waiting_for_parts := f.waiting; NEW.parts_ordered := f.ordered;
   END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER services_request_flags_guard BEFORE UPDATE ON public.services
FOR EACH ROW EXECUTE FUNCTION public.services_request_flags_guard();

CREATE OR REPLACE FUNCTION public.sync_part_request_ticket_flags()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.services%ROWTYPE; f record; a record; v_wait boolean; v_order boolean; v_resume boolean; v_review boolean;
BEGIN
 IF NEW.kind <> 'request' OR NEW.service_id IS NULL THEN RETURN NEW; END IF;
 SELECT * INTO s FROM public.services WHERE service_id=NEW.service_id FOR UPDATE;
 IF NOT FOUND THEN RETURN NEW; END IF;
 SELECT * INTO f FROM public.part_request_ticket_flags(NEW.service_id);
 v_wait := f.waiting AND NOT public.parts_locked_status(s.status::text);
 v_order := f.ordered AND NOT public.parts_locked_status(s.status::text);
 IF s.waiting_for_parts = v_wait AND s.parts_ordered = v_order THEN RETURN NEW; END IF;
 v_resume := (s.waiting_for_parts OR s.parts_ordered) AND NOT (v_wait OR v_order) AND NOT public.parts_locked_status(s.status::text);
 v_review := v_resume AND s.target_date < (now() AT TIME ZONE 'Asia/Manila')::date AND NOT s.is_on_hold AND NOT s.device_out_with_client;
 UPDATE public.services SET waiting_for_parts=v_wait, parts_ordered=v_order,
   target_review_pending=CASE WHEN v_review THEN true ELSE target_review_pending END
 WHERE service_id=s.service_id;
 SELECT * INTO a FROM public.actor_label(auth.uid());
 INSERT INTO public.activity_logs(actor_id,actor_name,action,entity_type,entity_id,changes)
 VALUES(auth.uid(),coalesce(a.name,'System'),'Parts request progress synchronized','service',s.service_id,
 jsonb_build_object('Request',NEW.request_id,'Request status',NEW.status,
   'Waiting for Parts',jsonb_build_object('from',s.waiting_for_parts,'to',v_wait),
   'Ordered',jsonb_build_object('from',s.parts_ordered,'to',v_order)));
 IF v_resume THEN
   INSERT INTO public.notifications(recipient_id,recipient_name,category,title,message,link,service_id)
   SELECT p.id,p.name,'part_request','Parts available',
     'All part requests for ' || s.service_id || ' are resolved. Waiting for Parts and Ordered are off.' ||
       CASE WHEN v_review THEN ' Review the overdue target date.' ELSE '' END,
     CASE WHEN public.is_admin_or_management(p.id) THEN '/manage-client?serviceId=' ELSE '/service-update?serviceId=' END || s.service_id,s.service_id
   FROM public.profiles p WHERE p.name = ANY(s.technicians || s.admin_reps);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER part_requests_sync_ticket_flags AFTER INSERT OR UPDATE OF status, part_id ON public.part_requests
FOR EACH ROW EXECUTE FUNCTION public.sync_part_request_ticket_flags();

CREATE OR REPLACE FUNCTION public.register_requested_part(_request_id uuid, _part jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.part_requests%ROWTYPE; p public.inventory_parts%ROWTYPE; a record; v_id text; v_qty integer; v_cost numeric; v_price numeric; v_reorder integer; v_status text;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_inventory_access(auth.uid()) THEN RAISE EXCEPTION 'Only inventory staff and management can register requested parts'; END IF;
 SELECT * INTO r FROM public.part_requests WHERE id=_request_id FOR UPDATE;
 IF NOT FOUND OR r.kind <> 'request' OR r.status IN ('Approved','Released to technician','Cancelled') THEN RAISE EXCEPTION 'This request is no longer open'; END IF;
 IF r.part_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.inventory_parts WHERE part_id=r.part_id) THEN
   RETURN jsonb_build_object('part_id',r.part_id,'already_linked',true);
 END IF;
 v_id := nullif(btrim(_part->>'part_id'),'');
 IF v_id IS NULL OR length(v_id)>100 OR v_id !~ '^[A-Za-z0-9_.-]+$' THEN RAISE EXCEPTION 'Enter a valid Part ID / SKU (letters, numbers, dots, hyphens or underscores)'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('register-requested-part:' || lower(v_id)));
 SELECT * INTO p FROM public.inventory_parts WHERE lower(part_id)=lower(v_id);
 IF NOT FOUND THEN
   IF nullif(btrim(_part->>'part_name'),'') IS NULL OR length(_part->>'part_name')>200 OR nullif(btrim(_part->>'device_type'),'') IS NULL THEN RAISE EXCEPTION 'Part name and device type are required'; END IF;
   IF NOT ((_part->>'device_type') = ANY(ARRAY['Mobile (iPhone)','Laptop (Mac)','iPad','Apple Watch','Mobile (Android)','Tablet (Android)','Laptop (Windows)','Computer (iMac)','Desktop Computer (Windows)','Computer (Mac Mini)','Drone','Speakers','AirPods','Go Pro','Gaming Consoles','Gaming Controllers','Headphones','Hard Drive and Data Recovery','Others'])) THEN RAISE EXCEPTION 'Choose a valid device type'; END IF;
   v_qty := coalesce((_part->>'quantity')::integer,0); v_reorder := coalesce((_part->>'reorder_level')::integer,0);
   v_cost := coalesce((_part->>'cost_price')::numeric,0); v_price := coalesce((_part->>'selling_price')::numeric,0);
   IF v_cost::text IN ('NaN','Infinity','-Infinity') OR v_price::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Enter valid prices'; END IF;
   IF v_qty<0 OR v_reorder<0 OR v_cost<0 OR v_price<0 OR v_qty>1000000 OR v_reorder>1000000 THEN RAISE EXCEPTION 'Quantities and prices must be zero or more'; END IF;
   v_status := CASE WHEN r.status='Ordered' AND v_qty=0 THEN 'On Order' WHEN r.status IN ('For Ordering','Ordering') AND v_qty=0 THEN 'For Ordering'
     WHEN v_qty=0 THEN 'Out of Stock' WHEN v_qty<=v_reorder AND v_reorder>0 THEN 'Low Stock' ELSE 'In Stock' END;
   INSERT INTO public.inventory_parts(part_id,part_name,category,brand,device_model,part_type,color,quantity,reorder_level,cost_price,selling_price,supplier,location,status,notes,date_ordered)
   VALUES(v_id,btrim(_part->>'part_name'),btrim(_part->>'device_type'),left(_part->>'brand',200),left(_part->>'device_model',200),left(_part->>'part_type',200),left(_part->>'color',100),v_qty,v_reorder,v_cost,v_price,left(_part->>'supplier',200),left(_part->>'location',200),v_status,left(_part->>'notes',2000),nullif(_part->>'date_ordered','')::date)
   RETURNING * INTO p;
 END IF;
 UPDATE public.part_requests SET part_id=p.part_id,part_name=p.part_name,brand=p.brand,device_model=p.device_model WHERE id=r.id;
 SELECT * INTO a FROM public.actor_label(auth.uid());
 INSERT INTO public.part_logs(part_id,action,quantity,service_id,performed_by,performed_by_name,notes)
 VALUES(p.part_id,'REGISTER',0,r.service_id,auth.uid(),a.name,'Linked to request ' || r.request_id);
 INSERT INTO public.activity_logs(actor_id,actor_name,action,entity_type,entity_id,changes)
 VALUES(auth.uid(),a.name,'Part registered from request','service',r.service_id,jsonb_build_object('Request',r.request_id,'Part ID',p.part_id,'Part name',p.part_name));
 RETURN jsonb_build_object('part_id',p.part_id,'already_linked',false);
END $$;
REVOKE ALL ON FUNCTION public.register_requested_part(uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.register_requested_part(uuid,jsonb) TO authenticated;
COMMENT ON COLUMN public.services.waiting_parts_note IS 'DEPRECATED: new parts updates use part_requests.inventory_remarks; retained for historical records.';
COMMENT ON COLUMN public.services.waiting_parts_note_tech IS 'DEPRECATED: new parts updates use part_requests.notes; retained for historical records.';
