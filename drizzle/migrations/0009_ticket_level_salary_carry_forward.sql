ALTER TABLE public.salary_disbursements ADD COLUMN service_allocations jsonb NOT NULL DEFAULT '[]'::jsonb, ADD COLUMN payout_transaction_id uuid REFERENCES public.transactions(id);
COMMENT ON COLUMN public.salary_disbursements.service_allocations IS 'Exact ticket membership for commissions; initial legacy membership inferred only from existing positive allocations, never cutoff overlap alone.';

UPDATE public.salary_disbursements p SET service_allocations = COALESCE((
 SELECT jsonb_agg(jsonb_build_object('serviceId', a.service_id, 'amount', a.amount) ORDER BY a.service_id)
 FROM (
  SELECT s.service_id, sum(b.cost) AS amount
  FROM public.services s JOIN public.service_breakdowns b ON b.service_id=s.service_id
  WHERE (COALESCE(s.date_completed,s.last_updated) AT TIME ZONE 'Asia/Manila')::date BETWEEN p.period_start AND p.period_end
    AND b.cost > 0
    AND (lower(trim(b.technician_name))=lower(trim(p.staff_name))
      OR (trim(COALESCE(b.technician_name,''))='' AND cardinality(s.technicians)=1 AND lower(trim(s.technicians[1]))=lower(trim(p.staff_name))))
  GROUP BY s.service_id
 ) a
), '[]'::jsonb) WHERE p.status='Disbursed';

CREATE OR REPLACE FUNCTION public.save_salary_payout(_payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 v_staff uuid := (_payload->>'staffId')::uuid;
 v_name text; v_actor text; v_salary numeric;
 v_start date := (_payload->>'periodStart')::date;
 v_end date := (_payload->>'periodEnd')::date;
 v_label text := _payload->>'periodLabel';
 v_amount numeric := (_payload->>'netPay')::numeric;
 v_gross numeric := (_payload->>'grossPay')::numeric;
 v_deductions numeric := COALESCE((_payload->>'totalDeductions')::numeric,0);
 v_alloc jsonb := COALESCE(_payload->'serviceAllocations','[]'::jsonb);
 v_old public.salary_disbursements%ROWTYPE;
 v_id uuid; v_tx uuid; v_ids text[]; v_item jsonb; v_cost numeric;
 v_description text; v_matches integer;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin_or_management(auth.uid()) THEN RAISE EXCEPTION 'Salary access required'; END IF;
 IF v_start IS NULL OR v_end IS NULL OR v_start>v_end OR COALESCE(v_label,'')='' OR v_amount IS NULL OR v_amount<=0 THEN RAISE EXCEPTION 'Invalid payout details'; END IF;
 IF jsonb_typeof(v_alloc)<>'array' THEN RAISE EXCEPTION 'Invalid ticket list'; END IF;
 -- Serialize membership checks and saving, including concurrent payouts for shared tickets.
 PERFORM pg_advisory_xact_lock(hashtext('salary-ticket-payout'));
 SELECT name,salary INTO v_name,v_salary FROM public.profiles WHERE id=v_staff;
 IF v_name IS NULL THEN RAISE EXCEPTION 'Staff account not found'; END IF;
 SELECT name INTO v_actor FROM public.profiles WHERE id=auth.uid();
 SELECT * INTO v_old FROM public.salary_disbursements WHERE staff_id=v_staff AND period_label=v_label FOR UPDATE;
 IF v_old.id IS NOT NULL AND (v_old.period_start<>v_start OR v_old.period_end<>v_end) THEN RAISE EXCEPTION 'Payout cutoff cannot change'; END IF;
 IF v_old.status='Disbursed' AND COALESCE((_payload->>'edit')::boolean,false)=false THEN RAISE EXCEPTION 'Already disbursed; unlock the existing payout to edit'; END IF;
 SELECT array_agg(x->>'serviceId') INTO v_ids FROM jsonb_array_elements(v_alloc) x;
 IF cardinality(v_ids)<> (SELECT count(DISTINCT x) FROM unnest(v_ids) x) THEN RAISE EXCEPTION 'Duplicate ticket in payout'; END IF;
 IF COALESCE(v_salary,0)<=0 THEN
  FOR v_item IN SELECT * FROM jsonb_array_elements(v_alloc) LOOP
   IF NOT EXISTS(SELECT 1 FROM public.services s WHERE s.service_id=v_item->>'serviceId' AND s.status='Completed' AND (COALESCE(s.date_completed,s.last_updated) AT TIME ZONE 'Asia/Manila')::date<=v_end) THEN RAISE EXCEPTION 'Ticket is not completed by the cutoff: %',v_item->>'serviceId'; END IF;
   IF EXISTS(SELECT 1 FROM public.salary_disbursements p, jsonb_array_elements(p.service_allocations) a WHERE p.status='Disbursed' AND a->>'serviceId'=v_item->>'serviceId' AND (p.period_start<>v_start OR p.period_end<>v_end)) THEN RAISE EXCEPTION 'Ticket already belongs to another paid cutoff: %',v_item->>'serviceId'; END IF;
   SELECT COALESCE(sum(b.cost),0) INTO v_cost FROM public.service_breakdowns b JOIN public.services s ON s.service_id=b.service_id WHERE b.service_id=v_item->>'serviceId' AND (lower(trim(b.technician_name))=lower(trim(v_name)) OR (trim(COALESCE(b.technician_name,''))='' AND cardinality(s.technicians)=1 AND lower(trim(s.technicians[1]))=lower(trim(v_name))));
   IF v_cost<=0 OR abs(v_cost-(v_item->>'amount')::numeric)>0.01 THEN RAISE EXCEPTION 'Ticket allocation changed; reload before disbursing: %',v_item->>'serviceId'; END IF;
  END LOOP;
  IF abs(COALESCE((SELECT sum((x->>'amount')::numeric) FROM jsonb_array_elements(v_alloc) x),0)-v_gross)>0.01 OR abs(v_gross-v_deductions-v_amount)>0.01 THEN RAISE EXCEPTION 'Commission totals changed; reload before disbursing'; END IF;
 ELSE
  IF jsonb_array_length(v_alloc)>0 THEN RAISE EXCEPTION 'Fixed salary payout cannot claim commission tickets'; END IF;
 END IF;
 -- Retain original membership after a correction removes a share; never leak it into another cutoff.
 IF v_old.status='Disbursed' THEN
  SELECT v_alloc || COALESCE(jsonb_agg(jsonb_build_object('serviceId',x->>'serviceId','amount',0)),'[]'::jsonb) INTO v_alloc
  FROM jsonb_array_elements(v_old.service_allocations) x WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v_alloc) a WHERE a->>'serviceId'=x->>'serviceId');
 END IF;
 v_description := v_name || ' — ' || v_label;
 v_tx := v_old.payout_transaction_id;
 IF v_tx IS NULL THEN
  SELECT count(*), (array_agg(id ORDER BY created_at))[1] INTO v_matches,v_tx FROM public.transactions WHERE type='Salary Disbursement' AND description=v_description;
  IF v_matches>1 THEN RAISE EXCEPTION 'Multiple salary expenses found; review before editing'; END IF;
 END IF;
 IF v_tx IS NULL AND v_old.id IS NOT NULL AND v_old.disbursed_at IS NOT NULL THEN
  -- The legacy bridge saved its remarks instead of the full cutoff description.
  SELECT count(*), (array_agg(id ORDER BY created_at))[1] INTO v_matches,v_tx FROM public.transactions WHERE type='Salary Disbursement' AND description=split_part(v_label,' - ',1)||' payout for '||v_name AND abs(extract(epoch FROM (transaction_date-v_old.disbursed_at)))<300;
  IF v_matches>1 THEN RAISE EXCEPTION 'Multiple legacy salary expenses found; review before editing'; END IF;
 END IF;
 IF v_tx IS NULL THEN
  INSERT INTO public.transactions(transaction_id,type,amount,fund_name,category,description,client_name,payment_method,status,created_by_name,created_by) VALUES('SAL-'||gen_random_uuid()::text,'Salary Disbursement',v_amount,_payload->>'fundSource','Expenses',v_description,v_name,'Bank Transfer','Completed',v_actor,auth.uid()) RETURNING id INTO v_tx;
 ELSE
  UPDATE public.transactions SET amount=v_amount,fund_name=_payload->>'fundSource',description=v_description,client_name=v_name,status='Completed',created_by_name=v_actor,updated_at=now() WHERE id=v_tx;
 END IF;
 INSERT INTO public.salary_disbursements(staff_id,staff_name,period_label,period_start,period_end,monthly_salary,workdays_in_period,days_present,daily_rate,contribution_pagibig,contribution_sss,contribution_philhealth,other_deductions,gross_pay,total_deductions,net_pay,overtime_hours,overtime_pay,bonus_allowance,additional_deductions,status,disbursed_at,disbursed_by,service_allocations,payout_transaction_id)
 VALUES(v_staff,v_name,v_label,v_start,v_end,COALESCE((_payload->>'monthlySalary')::numeric,0),COALESCE((_payload->>'workdaysInPeriod')::integer,0),COALESCE((_payload->>'daysPresent')::numeric,0),COALESCE((_payload->>'dailyRate')::numeric,0),COALESCE((_payload->>'contributionPagibig')::numeric,0),COALESCE((_payload->>'contributionSss')::numeric,0),COALESCE((_payload->>'contributionPhilhealth')::numeric,0),COALESCE((_payload->>'otherDeductions')::numeric,0),v_gross,v_deductions,v_amount,COALESCE((_payload->>'overtimeHours')::numeric,0),COALESCE((_payload->>'overtimePay')::numeric,0),COALESCE((_payload->>'bonusAllowance')::numeric,0),COALESCE(_payload->'additionalDeductions','[]'::jsonb),'Disbursed',now(),auth.uid(),v_alloc,v_tx)
 ON CONFLICT(staff_id,period_label) DO UPDATE SET net_pay=excluded.net_pay,gross_pay=excluded.gross_pay,total_deductions=excluded.total_deductions,monthly_salary=excluded.monthly_salary,workdays_in_period=excluded.workdays_in_period,days_present=excluded.days_present,daily_rate=excluded.daily_rate,contribution_pagibig=excluded.contribution_pagibig,contribution_sss=excluded.contribution_sss,contribution_philhealth=excluded.contribution_philhealth,other_deductions=excluded.other_deductions,overtime_hours=excluded.overtime_hours,overtime_pay=excluded.overtime_pay,bonus_allowance=excluded.bonus_allowance,additional_deductions=excluded.additional_deductions,status='Disbursed',disbursed_at=now(),disbursed_by=auth.uid(),service_allocations=excluded.service_allocations,payout_transaction_id=excluded.payout_transaction_id RETURNING id INTO v_id;
 INSERT INTO public.activity_logs(actor_id,actor_name,action,entity_type,entity_id,changes) VALUES(auth.uid(),v_actor,CASE WHEN v_old.id IS NULL THEN 'Disbursed salary with ticket allocations' ELSE 'Updated salary with ticket allocations' END,'salary',v_id::text,jsonb_build_object('staff',v_name,'cutoff',v_label,'before',v_old.net_pay,'after',v_amount,'services',v_alloc));
 RETURN jsonb_build_object('id',v_id,'transactionId',v_tx,'amount',v_amount);
END; $$;
REVOKE ALL ON FUNCTION public.save_salary_payout(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_salary_payout(jsonb) TO authenticated;
