-- Target dates from the approval day, and no target date while the device is out with the client
-- (applied to the live database on 2026-11-29; this file records it). Safe to run again.
--
-- * Approval (status moves from Pending Diagnosis / Confirmed Diagnosis / Waiting to Proceed to Proceed Repair or
--   Ongoing Service) stamps repair_approved_at and sets the target date to the approval day + repair time frame,
--   replacing the earlier date. Later repair time frame changes count from that day.
-- * Device Out with client: no target date. Turning it off stamps device_back_at and sets the date from the time
--   frame counted from that day.
-- One-time data change done with it (not repeated here): target dates were removed from the 22 open Device Out
-- tickets, with a log on each ticket; the old values are in backup.target_dates_device_out_20261129.

ALTER TABLE public.services ADD COLUMN IF NOT EXISTS repair_approved_at timestamptz;
ALTER TABLE public.services ADD COLUMN IF NOT EXISTS device_back_at timestamptz;
COMMENT ON COLUMN public.services.repair_approved_at IS 'Latest approval: the ticket moved from diagnosis/quotation (Pending Diagnosis, Confirmed Diagnosis, Waiting to Proceed) to Proceed Repair or Ongoing Service.';
COMMENT ON COLUMN public.services.device_back_at IS 'When Device Out with client was last turned off (device back in the shop).';

CREATE OR REPLACE FUNCTION public.services_auto_target_date()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Manila')::date;
  v_closed boolean := coalesce(NEW.status::text, '') IN ('Completed', 'Cancelled', 'RTO', 'RTO - ACTech', 'RTO - Client');
  v_pre boolean := coalesce(NEW.status::text, '') IN ('Pending Diagnosis', 'Confirmed Diagnosis', 'Waiting to Proceed');
  v_repair text := nullif(btrim(coalesce(NEW.repair_time_frame, '')), '');
  v_diag text := nullif(btrim(coalesce(NEW.estimated_completion, '')), '');
  v_prev date;
  v_typed boolean;
  v_approved_now boolean := false;
  v_back_now boolean := false;
  v_tf text;
  v_tf_label text;
  v_from date := v_today;
  v_from_note text := '';
  v_date date;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    v_prev := OLD.target_date;
    -- Approval: the ticket moves from diagnosis / quotation into the repair (client approval on /track, or staff).
    IF coalesce(OLD.status::text, '') IN ('Pending Diagnosis', 'Confirmed Diagnosis', 'Waiting to Proceed')
       AND NEW.status::text IN ('Proceed Repair', 'Ongoing Service') THEN
      NEW.repair_approved_at := now();
      v_approved_now := true;
    END IF;
    -- Device Out turned off: the device is back in the shop.
    IF coalesce(OLD.device_out_with_client, false) AND NOT coalesce(NEW.device_out_with_client, false) THEN
      NEW.device_back_at := now();
      v_back_now := true;
    END IF;
    v_typed := NEW.target_date IS NOT NULL AND NEW.target_date IS DISTINCT FROM OLD.target_date;
  ELSE
    v_typed := NEW.target_date IS NOT NULL;
  END IF;

  IF v_closed THEN
    IF v_typed THEN NEW.target_date_auto := false; END IF;
    RETURN NEW;
  END IF;

  -- Device out with the client: no target date. It's set again from the time frame when the device is back.
  IF coalesce(NEW.device_out_with_client, false) THEN
    IF NEW.target_date IS NOT NULL THEN
      INSERT INTO public.activity_logs (action, actor_id, actor_name, entity_type, entity_id, changes)
      VALUES ('Target date removed: the device is out with the client', NULL, 'System', 'service', NEW.service_id,
              jsonb_build_object('role', 'system',
                'Target Date', jsonb_build_object('from', to_char(NEW.target_date, 'MM-DD-YYYY'), 'to', '(none)')));
      NEW.target_date := NULL;
    END IF;
    NEW.target_date_auto := false;
    RETURN NEW;
  END IF;

  -- A date picked by staff is theirs (an approval later replaces a date picked before it).
  IF v_typed THEN
    NEW.target_date_auto := false;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- A screen that loaded the ticket before its automatic date existed sends it back empty: keep the date.
    IF NEW.target_date IS NULL AND OLD.target_date IS NOT NULL AND OLD.target_date_auto THEN
      NEW.target_date := OLD.target_date;
    END IF;
    NEW.target_date_auto := CASE WHEN NEW.target_date IS NULL THEN false ELSE OLD.target_date_auto END;
  ELSE
    NEW.target_date_auto := false;
  END IF;

  -- Approved tickets count from the approval day, or from the day the device came back if that was later.
  IF NEW.repair_approved_at IS NOT NULL AND NOT v_pre THEN
    v_from := (NEW.repair_approved_at AT TIME ZONE 'Asia/Manila')::date;
    v_from_note := 'approved ' || to_char(v_from, 'Mon DD');
    IF NEW.device_back_at IS NOT NULL AND (NEW.device_back_at AT TIME ZONE 'Asia/Manila')::date > v_from THEN
      v_from := (NEW.device_back_at AT TIME ZONE 'Asia/Manila')::date;
      v_from_note := 'device back ' || to_char(v_from, 'Mon DD');
    END IF;
  END IF;

  IF v_back_now AND coalesce(v_repair, v_diag) IS NOT NULL THEN
    -- Device back in the shop: counted from today.
    v_tf := coalesce(v_repair, v_diag);
    v_tf_label := CASE WHEN v_repair IS NOT NULL THEN 'Repair Time Frame' ELSE 'Diagnostic Time Frame' END;
    v_from := v_today; v_from_note := 'device back ' || to_char(v_today, 'Mon DD');
  ELSIF v_approved_now AND v_repair IS NOT NULL THEN
    -- Approval: the final target date is the approval day plus the repair time frame (replaces the earlier date).
    v_tf := v_repair; v_tf_label := 'Repair Time Frame';
    v_from := v_today; v_from_note := 'approved ' || to_char(v_today, 'Mon DD');
  ELSIF TG_OP = 'UPDATE' AND v_repair IS NOT NULL
        AND v_repair IS DISTINCT FROM nullif(btrim(coalesce(OLD.repair_time_frame, '')), '')
        AND (NEW.target_date IS NULL OR NEW.target_date_auto) THEN
    -- Repair time frame added or changed: an automatic (or missing) date follows it.
    v_tf := v_repair; v_tf_label := 'Repair Time Frame';
  ELSIF TG_OP = 'UPDATE' AND v_repair IS NULL AND v_diag IS NOT NULL
        AND v_diag IS DISTINCT FROM nullif(btrim(coalesce(OLD.estimated_completion, '')), '')
        AND (NEW.target_date IS NULL OR NEW.target_date_auto) THEN
    -- Diagnostic time frame set or changed while there's no repair time frame yet: counted from today.
    v_tf := v_diag; v_tf_label := 'Diagnostic Time Frame'; v_from := v_today; v_from_note := '';
  ELSIF NEW.target_date IS NULL AND coalesce(v_repair, v_diag) IS NOT NULL THEN
    -- Still no date: fill it from the repair time frame, else the diagnostic one.
    v_tf := coalesce(v_repair, v_diag);
    v_tf_label := CASE WHEN v_repair IS NOT NULL THEN 'Repair Time Frame' ELSE 'Diagnostic Time Frame' END;
    IF v_repair IS NULL THEN v_from := v_today; v_from_note := ''; END IF;
  ELSE
    RETURN NEW;
  END IF;

  v_date := public.target_date_from_time_frame(v_tf, v_from);
  IF v_date IS NULL THEN RETURN NEW; END IF;
  IF v_date IS NOT DISTINCT FROM NEW.target_date THEN
    NEW.target_date_auto := true;
    RETURN NEW;
  END IF;
  NEW.target_date := v_date;
  NEW.target_date_auto := true;
  INSERT INTO public.activity_logs (action, actor_id, actor_name, entity_type, entity_id, changes)
  VALUES ('Target date set automatically: ' || to_char(v_date, 'Mon DD, YYYY') || ' ('
            || CASE WHEN v_from_note <> '' THEN v_from_note || ' + ' ELSE '' END || v_tf_label || ': ' || v_tf || ')',
          NULL, 'System', 'service', NEW.service_id,
          jsonb_build_object('role', 'system',
            'Target Date', jsonb_build_object('from', coalesce(to_char(v_prev, 'MM-DD-YYYY'), '(empty)'), 'to', to_char(v_date, 'MM-DD-YYYY'))));
  RETURN NEW;
END $function$;
