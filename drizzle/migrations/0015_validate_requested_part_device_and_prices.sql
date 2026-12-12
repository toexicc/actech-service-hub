DO $$
DECLARE definition text;
BEGIN
 definition := pg_get_functiondef('public.register_requested_part(uuid,jsonb)'::regprocedure);
 definition := replace(definition,
 '   v_qty := coalesce',
 '   IF NOT ((_part->>''device_type'') = ANY(ARRAY[''Mobile (iPhone)'',''Laptop (Mac)'',''iPad'',''Apple Watch'',''Mobile (Android)'',''Tablet (Android)'',''Laptop (Windows)'',''Computer (iMac)'',''Desktop Computer (Windows)'',''Computer (Mac Mini)'',''Drone'',''Speakers'',''AirPods'',''Go Pro'',''Gaming Consoles'',''Gaming Controllers'',''Headphones'',''Hard Drive and Data Recovery'',''Others''])) THEN RAISE EXCEPTION ''Choose a valid device type''; END IF;
   v_qty := coalesce');
 definition := replace(definition,
 '   IF v_qty<0',
 '   IF v_cost::text IN (''NaN'',''Infinity'',''-Infinity'') OR v_price::text IN (''NaN'',''Infinity'',''-Infinity'') THEN RAISE EXCEPTION ''Enter valid prices''; END IF;
   IF v_qty<0');
 EXECUTE definition;
END $$;