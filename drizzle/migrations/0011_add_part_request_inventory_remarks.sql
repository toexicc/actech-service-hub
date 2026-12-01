ALTER TABLE public.part_requests
  ADD COLUMN IF NOT EXISTS inventory_remarks text;

CREATE OR REPLACE FUNCTION public.part_requests_before_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR public.has_inventory_access(v_uid) THEN RETURN NEW; END IF;
  IF OLD.requested_by IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Only inventory staff or management can change someone else''s request';
  END IF;
  IF OLD.status IN ('Approved', 'Released to technician', 'Cancelled') OR NEW.status IS DISTINCT FROM 'Cancelled' THEN
    RAISE EXCEPTION 'You can cancel your request while it''s waiting; anything else is done by inventory staff or management';
  END IF;
  NEW.kind := OLD.kind; NEW.return_reason := OLD.return_reason; NEW.part_id := OLD.part_id; NEW.part_name := OLD.part_name;
  NEW.quantity := OLD.quantity; NEW.service_id := OLD.service_id; NEW.requested_by := OLD.requested_by;
  NEW.requested_by_name := OLD.requested_by_name; NEW.notes := OLD.notes; NEW.inventory_remarks := OLD.inventory_remarks;
  NEW.after_lock := OLD.after_lock;
  NEW.approved_at := OLD.approved_at; NEW.approved_by := OLD.approved_by; NEW.approved_by_name := OLD.approved_by_name;
  NEW.defect_status := OLD.defect_status; NEW.defect_note := OLD.defect_note;
  NEW.cancelled_at := coalesce(NEW.cancelled_at, now());
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.part_requests_log()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid(); a record; v_what text; v_kind text; v_reason text; v_action text; v_changes jsonb;
BEGIN
  IF nullif(btrim(coalesce(NEW.service_id, '')), '') IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO a FROM public.actor_label(v_uid);
  v_kind := CASE WHEN NEW.kind = 'return' THEN 'return' ELSE 'request' END;
  v_what := NEW.quantity || '× ' || coalesce(NEW.part_name, NEW.part_id, 'part')
            || CASE WHEN NEW.part_id IS NOT NULL AND NEW.part_name IS NOT NULL AND NEW.part_name <> NEW.part_id THEN ' (' || NEW.part_id || ')' ELSE '' END;
  v_reason := CASE NEW.return_reason WHEN 'unused' THEN 'Not used' WHEN 'wrong_entry' THEN 'Wrong entry' WHEN 'defective' THEN 'Defective' END;

  IF TG_OP = 'INSERT' THEN
    v_action := CASE WHEN NEW.kind = 'return' THEN 'Part return requested: ' || v_what || ' · ' || v_reason
                     ELSE 'Part requested: ' || v_what END
                || CASE WHEN NEW.after_lock THEN ' (after the repair was done)' ELSE '' END;
    v_changes := jsonb_build_object('Request', NEW.request_id, 'Status', NEW.status)
                 || CASE WHEN nullif(btrim(coalesce(NEW.notes, '')), '') IS NOT NULL THEN jsonb_build_object('Note', NEW.notes) ELSE '{}'::jsonb END;
  ELSIF NEW.status IS DISTINCT FROM OLD.status AND NEW.status NOT IN ('Approved') THEN
    IF NEW.status = 'Cancelled' THEN
      v_action := 'Part ' || v_kind || CASE WHEN v_uid IS NOT NULL AND v_uid = NEW.requested_by THEN ' cancelled by the requester: ' ELSE ' declined: ' END || v_what;
      v_changes := jsonb_build_object('Request', NEW.request_id, 'Reason', coalesce(NEW.cancelled_reason, '—'),
                                      'Requested by', coalesce(NEW.requested_by_name, '—'));
    ELSE
      v_action := 'Part ' || v_kind || ' ' || NEW.request_id || ' set to ' || NEW.status || ': ' || v_what;
      v_changes := jsonb_build_object('Status', jsonb_build_object('from', OLD.status, 'to', NEW.status));
    END IF;
  ELSIF NEW.inventory_remarks IS DISTINCT FROM OLD.inventory_remarks THEN
    v_action := 'Part ' || v_kind || ' ' || NEW.request_id || ' remark updated: ' || v_what;
    v_changes := jsonb_build_object('Request', NEW.request_id, 'Status', NEW.status, 'Remark', coalesce(nullif(btrim(NEW.inventory_remarks), ''), 'Cleared'));
  ELSIF NEW.acknowledged_at IS NOT NULL AND OLD.acknowledged_at IS NULL AND NEW.status = OLD.status THEN
    v_action := 'Part ' || v_kind || ' marked as seen: ' || v_what;
    v_changes := jsonb_build_object('Request', NEW.request_id);
  ELSIF (NEW.defect_status IS DISTINCT FROM OLD.defect_status OR NEW.defect_note IS DISTINCT FROM OLD.defect_note) AND OLD.defect_status IS NOT NULL THEN
    v_action := 'Defective part ' || coalesce(NEW.part_id, NEW.part_name, 'part') || ': '
                || CASE WHEN NEW.defect_status IS DISTINCT FROM OLD.defect_status THEN coalesce(NEW.defect_status, '—') ELSE 'note updated' END;
    v_changes := jsonb_build_object('Request', NEW.request_id, 'Defective part', jsonb_build_object('from', OLD.defect_status, 'to', NEW.defect_status))
                 || CASE WHEN nullif(btrim(coalesce(NEW.defect_note, '')), '') IS NOT NULL THEN jsonb_build_object('Note', NEW.defect_note) ELSE '{}'::jsonb END;
  ELSE
    RETURN NULL;
  END IF;

  INSERT INTO public.activity_logs (action, actor_id, actor_name, entity_type, entity_id, changes)
  VALUES (v_action, v_uid, coalesce(a.name, 'System'), 'service', NEW.service_id, jsonb_build_object('role', coalesce(a.role, 'system')) || v_changes);
  RETURN NULL;
END $function$;