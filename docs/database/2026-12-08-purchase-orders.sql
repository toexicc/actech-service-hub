-- Purchase orders (Inventory → Purchase Orders). REFERENCE ONLY: applied directly to the live database on 2026-12-08.
-- This is not a migration and is deliberately kept out of drizzle/migrations and supabase/migrations: the project's
-- migrations (drizzle/migrations, run by Lovable) don't include these objects. If a later Lovable migration needs
-- them, write it with IF NOT EXISTS / CREATE OR REPLACE, because the objects already exist.
-- Every statement here is safe to run again.
--
-- Draft → Pending Approval → Ordered → Partially Completed → Completed, or Closed / Cancelled.
-- * Inventory staff and management make and receive POs; a management user other than the creator approves.
-- * Approving orders it: existing parts are marked On Order, new parts are added to the parts list as On Order
--   with no stock (like Batch Add), and ticket requests waiting for those parts (For Ordering) become Ordered.
-- * Receiving a delivery adds stock in one transaction (stock movement under the receiver, tagged with the PO),
--   sets the part's cost price to the price paid, moves waiting ticket requests to Received, and updates the PO's
--   status. A delivery key makes a resubmitted delivery a no-op, and no line can be received past what's left.
-- All writes go through the functions below; the tables are read-only to the app.

-- ---------------------------------------------------------------- tables

CREATE TABLE IF NOT EXISTS public.suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  contact_person text,
  phone text,
  email text,
  address text,
  notes text,
  created_by uuid,
  created_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS suppliers_name_key ON public.suppliers (lower(btrim(name)));

CREATE TABLE IF NOT EXISTS public.purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  po_number text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'Draft',
  supplier_id uuid REFERENCES public.suppliers(id) ON DELETE SET NULL,
  supplier_name text NOT NULL DEFAULT '',
  supplier_contact text,
  supplier_phone text,
  supplier_email text,
  supplier_address text,
  order_date date NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Manila')::date),
  expected_date date,
  ship_to text,
  requisitioner text,
  ship_via text,
  fob text,
  shipping_terms text,
  shipping_fee numeric(12,2) NOT NULL DEFAULT 0,
  tax_amount numeric(12,2) NOT NULL DEFAULT 0,
  other_charges numeric(12,2) NOT NULL DEFAULT 0,
  notes text,
  internal_notes text,
  created_by uuid,
  created_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  submitted_at timestamptz,
  submitted_by_name text,
  approved_at timestamptz,
  approved_by uuid,
  approved_by_name text,
  completed_at timestamptz,
  closed_at timestamptz,
  closed_by_name text,
  close_reason text,
  cancelled_at timestamptz,
  cancelled_by_name text,
  cancel_reason text,
  CONSTRAINT purchase_orders_status_check
    CHECK (status IN ('Draft', 'Pending Approval', 'Ordered', 'Partially Completed', 'Completed', 'Closed', 'Cancelled')),
  CONSTRAINT purchase_orders_charges_check CHECK (shipping_fee >= 0 AND tax_amount >= 0 AND other_charges >= 0)
);
CREATE INDEX IF NOT EXISTS purchase_orders_status_idx ON public.purchase_orders (status);

CREATE TABLE IF NOT EXISTS public.purchase_order_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  po_id uuid NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
  line_no int NOT NULL,
  part_id text,
  part_name text NOT NULL,
  device_type text,
  brand text,
  device_model text,
  color text,
  quantity int NOT NULL,
  unit_cost numeric(12,2) NOT NULL DEFAULT 0,
  received_qty int NOT NULL DEFAULT 0,
  received_cost numeric(14,2) NOT NULL DEFAULT 0,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT purchase_order_lines_qty_check CHECK (quantity > 0 AND unit_cost >= 0 AND received_qty >= 0 AND received_qty <= quantity)
);
CREATE INDEX IF NOT EXISTS purchase_order_lines_po_idx ON public.purchase_order_lines (po_id);
CREATE INDEX IF NOT EXISTS purchase_order_lines_part_idx ON public.purchase_order_lines (lower(part_id));

CREATE TABLE IF NOT EXISTS public.purchase_order_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  po_id uuid NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
  receipt_key uuid NOT NULL UNIQUE,
  received_at timestamptz NOT NULL DEFAULT now(),
  received_by uuid,
  received_by_name text,
  reference text,
  shipping_fee numeric(12,2) NOT NULL DEFAULT 0,
  tax_amount numeric(12,2) NOT NULL DEFAULT 0,
  other_charges numeric(12,2) NOT NULL DEFAULT 0,
  notes text,
  CONSTRAINT purchase_order_receipts_charges_check CHECK (shipping_fee >= 0 AND tax_amount >= 0 AND other_charges >= 0)
);
CREATE INDEX IF NOT EXISTS purchase_order_receipts_po_idx ON public.purchase_order_receipts (po_id);

CREATE TABLE IF NOT EXISTS public.purchase_order_receipt_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_id uuid NOT NULL REFERENCES public.purchase_order_receipts(id) ON DELETE CASCADE,
  line_id uuid NOT NULL REFERENCES public.purchase_order_lines(id) ON DELETE CASCADE,
  part_id text,
  quantity int NOT NULL,
  unit_cost numeric(12,2) NOT NULL DEFAULT 0,
  CONSTRAINT purchase_order_receipt_lines_qty_check CHECK (quantity > 0 AND unit_cost >= 0)
);
CREATE INDEX IF NOT EXISTS purchase_order_receipt_lines_receipt_idx ON public.purchase_order_receipt_lines (receipt_id);
CREATE INDEX IF NOT EXISTS purchase_order_receipt_lines_line_idx ON public.purchase_order_receipt_lines (line_id);

-- The PO a waiting ticket request was ordered on.
ALTER TABLE public.part_requests ADD COLUMN IF NOT EXISTS po_number text;

-- ---------------------------------------------------------------- access

ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_order_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_order_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_order_receipt_lines ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Inventory read suppliers" ON public.suppliers;
CREATE POLICY "Inventory read suppliers" ON public.suppliers FOR SELECT TO authenticated
  USING (public.is_admin_or_management(auth.uid()) OR public.has_inventory_access(auth.uid()));
DROP POLICY IF EXISTS "Inventory add suppliers" ON public.suppliers;
CREATE POLICY "Inventory add suppliers" ON public.suppliers FOR INSERT TO authenticated
  WITH CHECK (public.has_inventory_access(auth.uid()));
DROP POLICY IF EXISTS "Inventory edit suppliers" ON public.suppliers;
CREATE POLICY "Inventory edit suppliers" ON public.suppliers FOR UPDATE TO authenticated
  USING (public.has_inventory_access(auth.uid())) WITH CHECK (public.has_inventory_access(auth.uid()));

DROP POLICY IF EXISTS "Inventory read purchase orders" ON public.purchase_orders;
CREATE POLICY "Inventory read purchase orders" ON public.purchase_orders FOR SELECT TO authenticated
  USING (public.is_admin_or_management(auth.uid()) OR public.has_inventory_access(auth.uid()));
DROP POLICY IF EXISTS "Inventory read purchase order lines" ON public.purchase_order_lines;
CREATE POLICY "Inventory read purchase order lines" ON public.purchase_order_lines FOR SELECT TO authenticated
  USING (public.is_admin_or_management(auth.uid()) OR public.has_inventory_access(auth.uid()));
DROP POLICY IF EXISTS "Inventory read purchase order receipts" ON public.purchase_order_receipts;
CREATE POLICY "Inventory read purchase order receipts" ON public.purchase_order_receipts FOR SELECT TO authenticated
  USING (public.is_admin_or_management(auth.uid()) OR public.has_inventory_access(auth.uid()));
DROP POLICY IF EXISTS "Inventory read purchase order receipt lines" ON public.purchase_order_receipt_lines;
CREATE POLICY "Inventory read purchase order receipt lines" ON public.purchase_order_receipt_lines FOR SELECT TO authenticated
  USING (public.is_admin_or_management(auth.uid()) OR public.has_inventory_access(auth.uid()));

-- ---------------------------------------------------------------- helpers (not callable from the app)

CREATE OR REPLACE FUNCTION public.po_next_number()
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_prefix text := 'PO-' || to_char((now() AT TIME ZONE 'Asia/Manila')::date, 'YYMMDD') || '-';
  v_n int;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(v_prefix));
  SELECT coalesce(max(nullif(regexp_replace(substr(po_number, length(v_prefix) + 1), '\D', '', 'g'), '')::int), 0) + 1
    INTO v_n FROM public.purchase_orders WHERE po_number LIKE v_prefix || '%';
  RETURN v_prefix || lpad(v_n::text, 3, '0');
END $function$;

CREATE OR REPLACE FUNCTION public.po_log(_po_number text, _action text, _changes jsonb DEFAULT '{}'::jsonb)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE a record;
BEGIN
  SELECT * INTO a FROM public.actor_label(auth.uid());
  INSERT INTO public.activity_logs (action, actor_id, actor_name, entity_type, entity_id, changes)
  VALUES (_action, auth.uid(), coalesce(a.name, 'System'), 'purchase_order', _po_number,
          jsonb_build_object('role', coalesce(a.role, 'system')) || coalesce(_changes, '{}'::jsonb));
END $function$;

CREATE OR REPLACE FUNCTION public.po_notify(_recipients uuid[], _title text, _message text, _po_number text)
 RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $function$
  INSERT INTO public.notifications (recipient_id, recipient_name, category, title, message, link)
  SELECT p.id, p.name, 'part_request', _title, _message, '/inventory-management?tab=purchase-orders&po=' || _po_number
  FROM public.profiles p
  WHERE p.id = ANY(_recipients) AND coalesce(p.status, 'active') = 'active';
$function$;

CREATE OR REPLACE FUNCTION public.po_estimated_total(_po_id uuid)
 RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT coalesce((SELECT sum(quantity * unit_cost) FROM public.purchase_order_lines WHERE po_id = _po_id), 0)
       + coalesce((SELECT shipping_fee + tax_amount + other_charges FROM public.purchase_orders WHERE id = _po_id), 0)
$function$;

-- Another open PO still expects this part.
CREATE OR REPLACE FUNCTION public.po_part_still_on_order(_part_id text, _exclude_po uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.purchase_order_lines l JOIN public.purchase_orders o ON o.id = l.po_id
    WHERE lower(l.part_id) = lower(_part_id) AND o.id <> _exclude_po
      AND o.status IN ('Ordered', 'Partially Completed') AND l.received_qty < l.quantity)
$function$;

-- When a PO stops expecting parts (completed, closed, cancelled): parts nothing else is on order for go back to
-- their normal status, and ticket requests still waiting on it go back to For Ordering.
CREATE OR REPLACE FUNCTION public.po_release_open_items(_po_id uuid, _po_number text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE l record;
BEGIN
  FOR l IN SELECT DISTINCT part_id FROM public.purchase_order_lines WHERE po_id = _po_id AND part_id IS NOT NULL LOOP
    IF NOT public.po_part_still_on_order(l.part_id, _po_id) THEN
      UPDATE public.inventory_parts SET status = 'In Stock', updated_at = now()
       WHERE part_id = l.part_id AND status = 'On Order';
    END IF;
  END LOOP;
  UPDATE public.part_requests SET status = 'For Ordering', po_number = NULL, updated_at = now()
   WHERE po_number = _po_number AND kind = 'request' AND status = 'Ordered';
END $function$;

REVOKE ALL ON FUNCTION public.po_next_number() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.po_log(text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.po_notify(uuid[], text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.po_estimated_total(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.po_part_still_on_order(text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.po_release_open_items(uuid, text) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------- workflow

-- Create or update a draft: supplier (picked or new, saved for next time), header and items.
CREATE OR REPLACE FUNCTION public.po_save_draft(_po jsonb, _lines jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  a record;
  po public.purchase_orders%ROWTYPE;
  v_sup public.suppliers%ROWTYPE;
  v_id uuid := nullif(_po->>'id', '')::uuid;
  v_sup_id uuid := nullif(_po->>'supplier_id', '')::uuid;
  v_line jsonb;
  v_pid text;
  v_seen text[] := ARRAY[]::text[];
  v_new boolean := false;
  n int := 0;
  v_txt text;
BEGIN
  IF v_uid IS NULL OR NOT public.has_inventory_access(v_uid) THEN
    RAISE EXCEPTION 'Only inventory staff and management can make purchase orders';
  END IF;
  SELECT * INTO a FROM public.actor_label(v_uid);
  IF jsonb_typeof(_lines) IS DISTINCT FROM 'array' OR jsonb_array_length(_lines) = 0 THEN
    RAISE EXCEPTION 'Add at least one part';
  END IF;

  -- Supplier: the one picked, else the saved supplier with that name, else a new one.
  IF v_sup_id IS NOT NULL THEN
    SELECT * INTO v_sup FROM public.suppliers WHERE id = v_sup_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Supplier not found'; END IF;
  ELSE
    v_txt := nullif(btrim(coalesce(_po->>'supplier_name', '')), '');
    IF v_txt IS NULL THEN RAISE EXCEPTION 'Pick or add the supplier'; END IF;
    SELECT * INTO v_sup FROM public.suppliers WHERE lower(btrim(name)) = lower(v_txt);
    IF NOT FOUND THEN
      INSERT INTO public.suppliers (name, created_by, created_by_name) VALUES (v_txt, v_uid, a.name) RETURNING * INTO v_sup;
    END IF;
  END IF;
  -- Contact details typed on the PO keep the saved supplier up to date.
  UPDATE public.suppliers SET
    contact_person = coalesce(nullif(btrim(coalesce(_po->>'supplier_contact', '')), ''), contact_person),
    phone = coalesce(nullif(btrim(coalesce(_po->>'supplier_phone', '')), ''), phone),
    email = coalesce(nullif(btrim(coalesce(_po->>'supplier_email', '')), ''), email),
    address = coalesce(nullif(btrim(coalesce(_po->>'supplier_address', '')), ''), address),
    updated_at = now()
  WHERE id = v_sup.id RETURNING * INTO v_sup;

  IF v_id IS NULL THEN
    INSERT INTO public.purchase_orders (po_number, status, created_by, created_by_name)
    VALUES (public.po_next_number(), 'Draft', v_uid, a.name) RETURNING * INTO po;
    v_new := true;
  ELSE
    SELECT * INTO po FROM public.purchase_orders WHERE id = v_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Purchase order not found'; END IF;
    IF po.status <> 'Draft' THEN RAISE EXCEPTION '% is %, so it can''t be edited', po.po_number, lower(po.status); END IF;
  END IF;

  UPDATE public.purchase_orders SET
    supplier_id = v_sup.id, supplier_name = v_sup.name, supplier_contact = v_sup.contact_person,
    supplier_phone = v_sup.phone, supplier_email = v_sup.email, supplier_address = v_sup.address,
    order_date = coalesce(nullif(_po->>'order_date', '')::date, order_date),
    expected_date = nullif(_po->>'expected_date', '')::date,
    ship_to = nullif(btrim(coalesce(_po->>'ship_to', '')), ''),
    requisitioner = nullif(btrim(coalesce(_po->>'requisitioner', '')), ''),
    ship_via = nullif(btrim(coalesce(_po->>'ship_via', '')), ''),
    fob = nullif(btrim(coalesce(_po->>'fob', '')), ''),
    shipping_terms = nullif(btrim(coalesce(_po->>'shipping_terms', '')), ''),
    shipping_fee = greatest(coalesce(nullif(_po->>'shipping_fee', '')::numeric, 0), 0),
    tax_amount = greatest(coalesce(nullif(_po->>'tax_amount', '')::numeric, 0), 0),
    other_charges = greatest(coalesce(nullif(_po->>'other_charges', '')::numeric, 0), 0),
    notes = nullif(btrim(coalesce(_po->>'notes', '')), ''),
    internal_notes = nullif(btrim(coalesce(_po->>'internal_notes', '')), ''),
    updated_at = now()
  WHERE id = po.id RETURNING * INTO po;

  DELETE FROM public.purchase_order_lines WHERE po_id = po.id;
  FOR v_line IN SELECT * FROM jsonb_array_elements(_lines) LOOP
    n := n + 1;
    IF nullif(btrim(coalesce(v_line->>'part_name', '')), '') IS NULL THEN RAISE EXCEPTION 'Row %: add the part name', n; END IF;
    IF coalesce(nullif(v_line->>'quantity', '')::int, 0) < 1 THEN RAISE EXCEPTION 'Row %: the quantity must be at least 1', n; END IF;
    v_pid := nullif(btrim(coalesce(v_line->>'part_id', '')), '');
    IF v_pid IS NOT NULL THEN
      SELECT part_id INTO v_pid FROM public.inventory_parts WHERE lower(part_id) = lower(v_pid);
      IF NOT FOUND THEN RAISE EXCEPTION 'Row %: % is not in the parts list', n, v_line->>'part_id'; END IF;
      IF lower(v_pid) = ANY(v_seen) THEN RAISE EXCEPTION 'Row %: % is already on this purchase order', n, v_pid; END IF;
      v_seen := v_seen || lower(v_pid);
    END IF;
    INSERT INTO public.purchase_order_lines (po_id, line_no, part_id, part_name, device_type, brand, device_model, color, quantity, unit_cost, notes)
    VALUES (po.id, n, v_pid, btrim(v_line->>'part_name'),
            nullif(btrim(coalesce(v_line->>'device_type', '')), ''), nullif(btrim(coalesce(v_line->>'brand', '')), ''),
            nullif(btrim(coalesce(v_line->>'device_model', '')), ''), nullif(btrim(coalesce(v_line->>'color', '')), ''),
            (v_line->>'quantity')::int, greatest(coalesce(nullif(v_line->>'unit_cost', '')::numeric, 0), 0),
            nullif(btrim(coalesce(v_line->>'notes', '')), ''));
  END LOOP;

  PERFORM public.po_log(po.po_number, CASE WHEN v_new THEN 'Purchase order created (draft)' ELSE 'Draft updated' END,
    jsonb_build_object('Supplier', po.supplier_name, 'Items', n, 'Estimated total', public.po_estimated_total(po.id)));
  RETURN jsonb_build_object('id', po.id, 'po_number', po.po_number);
END $function$;

-- Draft → Pending Approval: management (other than the person submitting) are asked to approve.
CREATE OR REPLACE FUNCTION public.po_submit(_id uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_uid uuid := auth.uid(); a record; po public.purchase_orders%ROWTYPE; v_items int; v_total numeric; v_to uuid[];
BEGIN
  IF v_uid IS NULL OR NOT public.has_inventory_access(v_uid) THEN
    RAISE EXCEPTION 'Only inventory staff and management can submit purchase orders';
  END IF;
  SELECT * INTO a FROM public.actor_label(v_uid);
  SELECT * INTO po FROM public.purchase_orders WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Purchase order not found'; END IF;
  IF po.status <> 'Draft' THEN RAISE EXCEPTION '% is already %', po.po_number, lower(po.status); END IF;
  SELECT count(*) INTO v_items FROM public.purchase_order_lines WHERE po_id = po.id;
  IF v_items = 0 THEN RAISE EXCEPTION 'Add at least one part'; END IF;
  IF nullif(btrim(po.supplier_name), '') IS NULL THEN RAISE EXCEPTION 'Pick the supplier'; END IF;
  v_total := public.po_estimated_total(po.id);
  UPDATE public.purchase_orders SET status = 'Pending Approval', submitted_at = now(), submitted_by_name = a.name, updated_at = now()
   WHERE id = po.id;
  PERFORM public.po_log(po.po_number, 'Submitted for approval', jsonb_build_object('Supplier', po.supplier_name, 'Items', v_items, 'Estimated total', v_total));
  SELECT array_agg(DISTINCT user_id) INTO v_to FROM public.user_roles
   WHERE role::text = 'management' AND user_id IS DISTINCT FROM v_uid AND user_id IS DISTINCT FROM po.created_by;
  PERFORM public.po_notify(coalesce(v_to, ARRAY[]::uuid[]), 'Purchase order to approve',
    coalesce(a.name, 'Inventory') || ' submitted ' || po.po_number || ' (' || po.supplier_name || ', ' || v_items || ' item'
      || CASE WHEN v_items = 1 THEN '' ELSE 's' END || ', PHP ' || to_char(v_total, 'FM999,999,990.00') || ') for approval.',
    po.po_number);
END $function$;

-- Pending Approval → Draft, with what to change (the approver, or the creator taking it back).
CREATE OR REPLACE FUNCTION public.po_send_back(_id uuid, _reason text DEFAULT NULL)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_uid uuid := auth.uid(); a record; po public.purchase_orders%ROWTYPE;
BEGIN
  SELECT * INTO po FROM public.purchase_orders WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Purchase order not found'; END IF;
  IF v_uid IS NULL OR NOT (public.has_role(v_uid, 'management') OR (v_uid = po.created_by AND public.has_inventory_access(v_uid))) THEN
    RAISE EXCEPTION 'Only management or the person who made it can send it back';
  END IF;
  IF po.status <> 'Pending Approval' THEN RAISE EXCEPTION '% isn''t waiting for approval', po.po_number; END IF;
  IF v_uid IS DISTINCT FROM po.created_by AND nullif(btrim(coalesce(_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Say what needs changing';
  END IF;
  SELECT * INTO a FROM public.actor_label(v_uid);
  UPDATE public.purchase_orders SET status = 'Draft', updated_at = now() WHERE id = po.id;
  PERFORM public.po_log(po.po_number, 'Sent back to draft', jsonb_build_object('Reason', coalesce(nullif(btrim(_reason), ''), '—')));
  IF po.created_by IS NOT NULL AND po.created_by IS DISTINCT FROM v_uid THEN
    PERFORM public.po_notify(ARRAY[po.created_by], 'Purchase order sent back',
      coalesce(a.name, 'Management') || ' sent ' || po.po_number || ' back to draft: ' || btrim(_reason), po.po_number);
  END IF;
END $function$;

-- Pending Approval → Ordered (management, not the person who made it). Places the order.
CREATE OR REPLACE FUNCTION public.po_approve(_id uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  a record;
  po public.purchase_orders%ROWTYPE;
  l record;
  r record;
  v_pid text;
  v_left int;
  v_new_parts int := 0;
  v_requests int := 0;
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'management') THEN
    RAISE EXCEPTION 'Only management can approve purchase orders';
  END IF;
  SELECT * INTO a FROM public.actor_label(v_uid);
  SELECT * INTO po FROM public.purchase_orders WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Purchase order not found'; END IF;
  IF po.status <> 'Pending Approval' THEN RAISE EXCEPTION '% isn''t waiting for approval (it''s %)', po.po_number, lower(po.status); END IF;
  IF po.created_by = v_uid THEN
    RAISE EXCEPTION 'You made % yourself, so another manager has to approve it', po.po_number;
  END IF;

  FOR l IN SELECT * FROM public.purchase_order_lines WHERE po_id = po.id ORDER BY line_no FOR UPDATE LOOP
    v_pid := l.part_id;
    IF v_pid IS NULL THEN
      -- New part: added to the parts list as On Order with no stock, like Batch Add's On Order.
      LOOP
        v_pid := 'PRT' || lpad(floor(random() * 100000000)::bigint::text, 8, '0');
        EXIT WHEN NOT EXISTS (SELECT 1 FROM public.inventory_parts WHERE part_id = v_pid);
      END LOOP;
      INSERT INTO public.inventory_parts (part_id, part_name, category, brand, device_model, color, quantity, cost_price, supplier, date_ordered, status, notes)
      VALUES (v_pid, l.part_name, l.device_type, l.brand, l.device_model, l.color, 0, l.unit_cost, po.supplier_name, po.order_date, 'On Order',
              'Added from ' || po.po_number);
      INSERT INTO public.part_logs (part_id, action, quantity, performed_by, performed_by_name, notes)
      VALUES (v_pid, 'ADD', 0, v_uid, a.name, 'Added from ' || po.po_number || ': ' || l.part_name);
      UPDATE public.purchase_order_lines SET part_id = v_pid WHERE id = l.id;
      v_new_parts := v_new_parts + 1;
    ELSE
      UPDATE public.inventory_parts SET status = 'On Order', date_ordered = po.order_date, updated_at = now() WHERE part_id = v_pid;
    END IF;
    INSERT INTO public.part_logs (part_id, action, quantity, performed_by, performed_by_name, notes)
    VALUES (v_pid, 'ORDER', l.quantity, v_uid, a.name, 'Ordered on ' || po.po_number || ' from ' || po.supplier_name);

    -- Tickets waiting for this part (For Ordering): their requests are now ordered on this PO.
    v_left := l.quantity;
    FOR r IN SELECT id, quantity, requested_by, requested_by_name, service_id, part_name, request_id FROM public.part_requests
              WHERE kind = 'request' AND lower(part_id) = lower(v_pid) AND status IN ('For Ordering', 'Ordering')
              ORDER BY created_at LOOP
      EXIT WHEN v_left <= 0;
      CONTINUE WHEN coalesce(r.quantity, 1) > v_left;  -- only requests the order fully covers
      UPDATE public.part_requests SET status = 'Ordered', po_number = po.po_number, updated_at = now() WHERE id = r.id;
      v_left := v_left - coalesce(r.quantity, 1);
      v_requests := v_requests + 1;
      IF r.requested_by IS NOT NULL AND r.requested_by IS DISTINCT FROM v_uid THEN
        INSERT INTO public.notifications (recipient_id, recipient_name, category, title, message, link, service_id)
        VALUES (r.requested_by, r.requested_by_name, 'part_request', 'Part request update',
                coalesce(r.part_name, v_pid) || ' for ' || coalesce(r.service_id, 'your ticket') || ' has been ordered (' || po.po_number || ').',
                CASE WHEN public.is_admin_or_management(r.requested_by) THEN '/manage-client?serviceId=' ELSE '/service-update?serviceId=' END || r.service_id,
                r.service_id);
      END IF;
    END LOOP;
  END LOOP;

  UPDATE public.purchase_orders SET status = 'Ordered', approved_at = now(), approved_by = v_uid, approved_by_name = a.name, updated_at = now()
   WHERE id = po.id;
  PERFORM public.po_log(po.po_number, 'Approved and ordered from ' || po.supplier_name,
    jsonb_build_object('Approved by', a.name, 'Estimated total', public.po_estimated_total(po.id))
    || CASE WHEN v_new_parts > 0 THEN jsonb_build_object('New parts added to the list', v_new_parts) ELSE '{}'::jsonb END
    || CASE WHEN v_requests > 0 THEN jsonb_build_object('Ticket requests now ordered', v_requests) ELSE '{}'::jsonb END);
  IF po.created_by IS NOT NULL THEN
    PERFORM public.po_notify(ARRAY[po.created_by], 'Purchase order approved',
      coalesce(a.name, 'Management') || ' approved ' || po.po_number || '. It''s ordered: download the PO for ' || po.supplier_name || '.', po.po_number);
  END IF;
  RETURN jsonb_build_object('po_number', po.po_number, 'new_parts', v_new_parts, 'requests_ordered', v_requests);
END $function$;

-- Receive a delivery: quantities and prices actually received, plus this delivery's charges.
-- _lines: [{ "line_id": uuid, "quantity": int, "unit_cost": number }]. _receipt_key makes a resubmission a no-op.
CREATE OR REPLACE FUNCTION public.po_receive(
  _id uuid, _receipt_key uuid, _lines jsonb, _reference text DEFAULT NULL,
  _shipping_fee numeric DEFAULT 0, _tax_amount numeric DEFAULT 0, _other_charges numeric DEFAULT 0, _notes text DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  a record;
  po public.purchase_orders%ROWTYPE;
  l public.purchase_order_lines%ROWTYPE;
  r record;
  v_item jsonb;
  v_rid uuid;
  v_qty int;
  v_cost numeric;
  v_units int := 0;
  v_value numeric := 0;
  v_items jsonb := '[]'::jsonb;
  v_left int;
  v_status text;
  v_ref text := nullif(btrim(coalesce(_reference, '')), '');
  v_tag text;
  v_stock int;
BEGIN
  IF v_uid IS NULL OR NOT public.has_inventory_access(v_uid) THEN
    RAISE EXCEPTION 'Only inventory staff and management can receive deliveries';
  END IF;
  IF _receipt_key IS NULL THEN RAISE EXCEPTION 'Missing delivery key'; END IF;
  -- Already saved (double click, retry): nothing is added again.
  IF EXISTS (SELECT 1 FROM public.purchase_order_receipts WHERE receipt_key = _receipt_key) THEN
    RETURN jsonb_build_object('duplicate', true);
  END IF;
  SELECT * INTO a FROM public.actor_label(v_uid);
  SELECT * INTO po FROM public.purchase_orders WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Purchase order not found'; END IF;
  IF po.status NOT IN ('Ordered', 'Partially Completed') THEN
    RAISE EXCEPTION 'Deliveries can only be received on an ordered purchase order (% is %)', po.po_number, lower(po.status);
  END IF;
  IF jsonb_typeof(_lines) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Nothing to receive'; END IF;

  v_tag := 'Received on ' || po.po_number || coalesce(' (' || v_ref || ')', '');
  INSERT INTO public.purchase_order_receipts (po_id, receipt_key, received_by, received_by_name, reference, shipping_fee, tax_amount, other_charges, notes)
  VALUES (po.id, _receipt_key, v_uid, a.name, v_ref, greatest(coalesce(_shipping_fee, 0), 0), greatest(coalesce(_tax_amount, 0), 0),
          greatest(coalesce(_other_charges, 0), 0), nullif(btrim(coalesce(_notes, '')), ''))
  RETURNING id INTO v_rid;

  FOR v_item IN SELECT * FROM jsonb_array_elements(_lines) LOOP
    v_qty := coalesce(nullif(v_item->>'quantity', '')::int, 0);
    CONTINUE WHEN v_qty = 0;
    IF v_qty < 0 THEN RAISE EXCEPTION 'Quantities can''t be negative'; END IF;
    SELECT * INTO l FROM public.purchase_order_lines WHERE id = (v_item->>'line_id')::uuid AND po_id = po.id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'That item isn''t on %', po.po_number; END IF;
    IF v_qty > l.quantity - l.received_qty THEN
      RAISE EXCEPTION 'Only % more of % can be received on % (% ordered, % already received)',
        l.quantity - l.received_qty, l.part_name, po.po_number, l.quantity, l.received_qty;
    END IF;
    IF l.part_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.inventory_parts WHERE part_id = l.part_id) THEN
      RAISE EXCEPTION '% is no longer in the parts list', l.part_name;
    END IF;
    v_cost := greatest(coalesce(nullif(v_item->>'unit_cost', '')::numeric, l.unit_cost), 0);

    INSERT INTO public.purchase_order_receipt_lines (receipt_id, line_id, part_id, quantity, unit_cost)
    VALUES (v_rid, l.id, l.part_id, v_qty, v_cost);
    UPDATE public.purchase_order_lines SET received_qty = received_qty + v_qty, received_cost = received_cost + v_qty * v_cost
     WHERE id = l.id;

    -- Stock goes up (the stock movement is recorded under the receiver), the cost price becomes the price paid,
    -- and the part stops showing On Order once nothing more is expected.
    UPDATE public.inventory_parts SET
      quantity = coalesce(quantity, 0) + v_qty,
      cost_price = CASE WHEN v_cost > 0 THEN v_cost ELSE cost_price END,
      supplier = po.supplier_name,
      status = CASE WHEN status = 'On Order' AND l.received_qty + v_qty >= l.quantity
                         AND NOT public.po_part_still_on_order(l.part_id, po.id) THEN 'In Stock' ELSE status END,
      updated_at = now()
    WHERE part_id = l.part_id
    RETURNING quantity INTO v_stock;
    UPDATE public.stock_movements SET notes = v_tag
     WHERE id = (SELECT id FROM public.stock_movements WHERE part_id = l.part_id AND created_at = now()
                   AND movement_type = 'stock_in' ORDER BY created_at DESC LIMIT 1);
    INSERT INTO public.part_logs (part_id, action, quantity, performed_by, performed_by_name, notes)
    VALUES (l.part_id, 'RECEIVE', v_qty, v_uid, a.name, v_tag);

    -- Ticket requests ordered on this PO: received, ready for inventory to add to the ticket.
    v_left := v_qty;
    FOR r IN SELECT id, quantity, requested_by, requested_by_name, service_id, part_name FROM public.part_requests
              WHERE po_number = po.po_number AND kind = 'request' AND lower(part_id) = lower(l.part_id) AND status = 'Ordered'
              ORDER BY created_at LOOP
      EXIT WHEN v_left <= 0;
      CONTINUE WHEN coalesce(r.quantity, 1) > v_left;
      UPDATE public.part_requests SET status = 'Received', updated_at = now() WHERE id = r.id;
      v_left := v_left - coalesce(r.quantity, 1);
      IF r.requested_by IS NOT NULL AND r.requested_by IS DISTINCT FROM v_uid THEN
        INSERT INTO public.notifications (recipient_id, recipient_name, category, title, message, link, service_id)
        VALUES (r.requested_by, r.requested_by_name, 'part_request', 'Part request update',
                coalesce(r.part_name, l.part_name) || ' for ' || coalesce(r.service_id, 'your ticket')
                  || ' has arrived (' || po.po_number || '). Inventory will add it to the ticket.',
                CASE WHEN public.is_admin_or_management(r.requested_by) THEN '/manage-client?serviceId=' ELSE '/service-update?serviceId=' END || r.service_id,
                r.service_id);
      END IF;
    END LOOP;

    v_units := v_units + v_qty;
    v_value := v_value + v_qty * v_cost;
    v_items := v_items || jsonb_build_object('part_id', l.part_id, 'part_name', l.part_name, 'quantity', v_qty, 'unit_cost', v_cost, 'stock_after', v_stock);
  END LOOP;

  IF v_units = 0 THEN RAISE EXCEPTION 'Enter how many arrived for at least one item'; END IF;

  v_status := CASE WHEN EXISTS (SELECT 1 FROM public.purchase_order_lines WHERE po_id = po.id AND received_qty < quantity)
                   THEN 'Partially Completed' ELSE 'Completed' END;
  UPDATE public.purchase_orders SET status = v_status, updated_at = now(),
    completed_at = CASE WHEN v_status = 'Completed' THEN now() ELSE completed_at END
  WHERE id = po.id;

  PERFORM public.po_log(po.po_number,
    'Delivery received: ' || v_units || ' unit' || CASE WHEN v_units = 1 THEN '' ELSE 's' END
      || coalesce(' (' || v_ref || ')', '') || '. ' || v_status,
    jsonb_build_object('Received by', a.name, 'Items',
      (SELECT string_agg((x->>'quantity') || '× ' || (x->>'part_name'), ', ') FROM jsonb_array_elements(v_items) x),
      'Value received', round(v_value, 2),
      'Charges', round(greatest(coalesce(_shipping_fee, 0), 0) + greatest(coalesce(_tax_amount, 0), 0) + greatest(coalesce(_other_charges, 0), 0), 2),
      'Status', jsonb_build_object('from', po.status, 'to', v_status)));
  RETURN jsonb_build_object('receipt_id', v_rid, 'status', v_status, 'units', v_units, 'items', v_items);
END $function$;

-- Partly received and the rest won't come: Closed.
CREATE OR REPLACE FUNCTION public.po_close(_id uuid, _reason text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_uid uuid := auth.uid(); a record; po public.purchase_orders%ROWTYPE; v_received int;
BEGIN
  IF v_uid IS NULL OR NOT public.has_inventory_access(v_uid) THEN
    RAISE EXCEPTION 'Only inventory staff and management can close purchase orders';
  END IF;
  IF nullif(btrim(coalesce(_reason, '')), '') IS NULL THEN RAISE EXCEPTION 'Say why the rest won''t be ordered'; END IF;
  SELECT * INTO a FROM public.actor_label(v_uid);
  SELECT * INTO po FROM public.purchase_orders WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Purchase order not found'; END IF;
  IF po.status NOT IN ('Ordered', 'Partially Completed') THEN RAISE EXCEPTION '% is %, so it can''t be closed', po.po_number, lower(po.status); END IF;
  SELECT coalesce(sum(received_qty), 0) INTO v_received FROM public.purchase_order_lines WHERE po_id = po.id;
  IF v_received = 0 THEN RAISE EXCEPTION 'Nothing has been received on % yet: cancel it instead', po.po_number; END IF;
  UPDATE public.purchase_orders SET status = 'Closed', closed_at = now(), closed_by_name = a.name, close_reason = btrim(_reason), updated_at = now()
   WHERE id = po.id;
  PERFORM public.po_release_open_items(po.id, po.po_number);
  PERFORM public.po_log(po.po_number, 'Closed: the rest won''t be ordered', jsonb_build_object('Reason', btrim(_reason)));
END $function$;

-- Draft, waiting or ordered with nothing received: Cancelled.
CREATE OR REPLACE FUNCTION public.po_cancel(_id uuid, _reason text DEFAULT NULL)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_uid uuid := auth.uid(); a record; po public.purchase_orders%ROWTYPE; v_received int;
BEGIN
  IF v_uid IS NULL OR NOT public.has_inventory_access(v_uid) THEN
    RAISE EXCEPTION 'Only inventory staff and management can cancel purchase orders';
  END IF;
  SELECT * INTO a FROM public.actor_label(v_uid);
  SELECT * INTO po FROM public.purchase_orders WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Purchase order not found'; END IF;
  IF po.status NOT IN ('Draft', 'Pending Approval', 'Ordered') THEN
    RAISE EXCEPTION '% is %, so it can''t be cancelled%', po.po_number, lower(po.status),
      CASE WHEN po.status = 'Partially Completed' THEN ': close it instead' ELSE '' END;
  END IF;
  SELECT coalesce(sum(received_qty), 0) INTO v_received FROM public.purchase_order_lines WHERE po_id = po.id;
  IF v_received > 0 THEN RAISE EXCEPTION 'Part of % has been received: close it instead', po.po_number; END IF;
  IF po.status = 'Ordered' AND nullif(btrim(coalesce(_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Say why the order is cancelled';
  END IF;
  UPDATE public.purchase_orders SET status = 'Cancelled', cancelled_at = now(), cancelled_by_name = a.name,
    cancel_reason = nullif(btrim(coalesce(_reason, '')), ''), updated_at = now()
   WHERE id = po.id;
  IF po.status = 'Ordered' THEN PERFORM public.po_release_open_items(po.id, po.po_number); END IF;
  PERFORM public.po_log(po.po_number, 'Cancelled', jsonb_build_object('Was', po.status, 'Reason', coalesce(nullif(btrim(_reason), ''), '—')));
  IF po.created_by IS NOT NULL AND po.created_by IS DISTINCT FROM v_uid AND po.status <> 'Draft' THEN
    PERFORM public.po_notify(ARRAY[po.created_by], 'Purchase order cancelled',
      coalesce(a.name, 'Management') || ' cancelled ' || po.po_number || coalesce(': ' || nullif(btrim(_reason), ''), '.'), po.po_number);
  END IF;
END $function$;

-- While it's on order: a new expected delivery date or internal notes.
CREATE OR REPLACE FUNCTION public.po_update_open(_id uuid, _expected_date date, _internal_notes text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_uid uuid := auth.uid(); po public.purchase_orders%ROWTYPE; v_changes jsonb := '{}'::jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.has_inventory_access(v_uid) THEN
    RAISE EXCEPTION 'Only inventory staff and management can change purchase orders';
  END IF;
  SELECT * INTO po FROM public.purchase_orders WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Purchase order not found'; END IF;
  IF po.status NOT IN ('Pending Approval', 'Ordered', 'Partially Completed') THEN
    RAISE EXCEPTION '% is %: edit the draft instead', po.po_number, lower(po.status);
  END IF;
  IF _expected_date IS DISTINCT FROM po.expected_date THEN
    v_changes := v_changes || jsonb_build_object('Expected delivery', jsonb_build_object(
      'from', coalesce(to_char(po.expected_date, 'Mon DD, YYYY'), '(none)'), 'to', coalesce(to_char(_expected_date, 'Mon DD, YYYY'), '(none)')));
  END IF;
  IF nullif(btrim(coalesce(_internal_notes, '')), '') IS DISTINCT FROM po.internal_notes THEN
    v_changes := v_changes || jsonb_build_object('Internal notes', coalesce(nullif(btrim(coalesce(_internal_notes, '')), ''), '(none)'));
  END IF;
  IF v_changes = '{}'::jsonb THEN RETURN; END IF;
  UPDATE public.purchase_orders SET expected_date = _expected_date, internal_notes = nullif(btrim(coalesce(_internal_notes, '')), ''), updated_at = now()
   WHERE id = po.id;
  PERFORM public.po_log(po.po_number, 'Details updated', v_changes);
END $function$;
