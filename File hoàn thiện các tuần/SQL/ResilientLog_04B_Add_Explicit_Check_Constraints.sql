/*
 ResilientLog - Script 04B: Add explicit single-row CHECK constraints
 PostgreSQL 16 + PostGIS 3.4
 Source: Physical Data Model (20261205-145921).xml

 SAFETY:
 - Adds explicit row-level CHECK rules from the PDM only where every referenced column exists in Script 01.
 - Two PDM labels were deliberately omitted: FLOOD_EVENT.Muc_san_sang and
   LOCATION.Hang_san_sang are absent from the actual table definitions in Script 01.
 - Does not modify tables, columns, PK, FK, UNIQUE indexes, data, FR/NFR or application logic.
 - Rerunnable: checks pg_constraint by constraint name and table before adding.
 - Existing data is validated immediately; if any existing row violates a rule,
   the transaction stops and rolls back. Resolve data/PDM mismatch before retrying.
 - Cross-table, cross-row, trigger/service and transaction invariants are deliberately
   excluded and documented separately; CHECK cannot enforce them correctly.
*/
BEGIN;

DO $migration$
DECLARE
    v_table text;
    v_name text;
    v_expr text;
BEGIN
    v_table := 'SOURCE_CATALOG';
    v_name := 'ck_source_catalog_vai_tro';
    v_expr := $check$"Vai_tro" IN ('Nguồn chính trong workbook gốc','Nguồn đối chứng bổ sung ngoài workbook')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'FLOOD_EVENT';
    v_name := 'ck_flood_event_type';
    v_expr := $check$"Loai_su_kien_chuan_hoa" IN ('Mưa','Triều cường','Mưa kết hợp triều cường')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'FLOOD_EVENT';
    v_name := 'ck_flood_event_evidence';
    v_expr := $check$"Muc_bang_chung" IN ('Trực tiếp','Theo tuyến','Một phần','Cần rà soát')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'FLOOD_EVENT';
    v_name := 'ck_flood_event_location_level';
    v_expr := $check$"Cap_dinh_vi_su_kien" IN ('Giao lộ/mốc rõ','Mốc/đoạn một phần','Chỉ tên tuyến','Cần rà tên')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'FLOOD_EVENT';
    v_name := 'ck_flood_event_depth_range';
    v_expr := $check$("Do_sau_min_cm" IS NULL OR "Do_sau_min_cm" >= 0) AND ("Do_sau_max_cm" IS NULL OR "Do_sau_max_cm" >= 0) AND ("Do_sau_min_cm" IS NULL OR "Do_sau_max_cm" IS NULL OR "Do_sau_max_cm" >= "Do_sau_min_cm")$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'FLOOD_EVENT';
    v_name := 'ck_flood_event_duration_range';
    v_expr := $check$("Thoi_gian_min_h" IS NULL OR "Thoi_gian_min_h" >= 0) AND ("Thoi_gian_max_h" IS NULL OR "Thoi_gian_max_h" >= 0) AND ("Thoi_gian_min_h" IS NULL OR "Thoi_gian_max_h" IS NULL OR "Thoi_gian_max_h" >= "Thoi_gian_min_h")$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'SCENARIO';
    v_name := 'ck_scenario_mvp_role';
    v_expr := $check$"Vai_tro_trong_MVP" IN ('HISTORICAL_ADVISORY','COMBINED_HISTORICAL_ADVISORY')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'SCENARIO_COMPOSITION';
    v_name := 'ck_scenario_composition_not_self';
    v_expr := $check$"Combined_Scenario_ID" <> "Component_Scenario_ID"$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'COST_CONFIG';
    v_name := 'ck_cost_config_status';
    v_expr := $check$"Status" IN ('DRAFT','FIXED')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'REFERENCE_SPEED';
    v_name := 'ck_reference_speed_positive';
    v_expr := $check$"Reference_Speed_kmh" > 0$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'RANKING_RULE';
    v_name := 'ck_ranking_rule_strategy';
    v_expr := $check$"Ranking_Strategy" IN ('LEXICOGRAPHIC','LEXICOGRAPHIC_V1')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'CONFIG_SET';
    v_name := 'ck_config_gps_accuracy_nonnegative';
    v_expr := $check$"GPS_Accuracy_Threshold_m" >= 0$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'CONFIG_SET';
    v_name := 'ck_config_gps_max_age_positive';
    v_expr := $check$"GPS_Sample_Max_Age_s" > 0$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'CONFIG_SET';
    v_name := 'ck_config_warning_distance_positive';
    v_expr := $check$"Warning_Distance_m" > 0$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'CONFIG_SET';
    v_name := 'ck_config_yen_k_range';
    v_expr := $check$"Yen_K" BETWEEN 1 AND 3$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'CONFIG_SET';
    v_name := 'ck_config_jaccard_range';
    v_expr := $check$"Jaccard_Threshold" BETWEEN 0 AND 1$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'CONFIG_SET';
    v_name := 'ck_config_gps_update_positive';
    v_expr := $check$"GPS_Update_Interval_s" > 0$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'CONFIG_SET';
    v_name := 'ck_config_step_distance_positive';
    v_expr := $check$"Step_Distance_m" > 0$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'DELIVERY_SESSION';
    v_name := 'ck_session_origin_method';
    v_expr := $check$"Origin_Selection_Method" IN ('DEVICE_GPS','MAP_MANUAL')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'DELIVERY_SESSION';
    v_name := 'ck_session_origin_gps_xor';
    v_expr := $check$(("Origin_Selection_Method"='DEVICE_GPS' AND "Origin_GPS_Latitude" IS NOT NULL AND "Origin_GPS_Longitude" IS NOT NULL AND "Origin_GPS_Timestamp" IS NOT NULL) OR ("Origin_Selection_Method"='MAP_MANUAL' AND "Origin_GPS_Latitude" IS NULL AND "Origin_GPS_Longitude" IS NULL AND "Origin_GPS_Timestamp" IS NULL AND "Origin_GPS_Accuracy_m" IS NULL))$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'DELIVERY_SESSION';
    v_name := 'ck_session_origin_latitude';
    v_expr := $check$"Origin_GPS_Latitude" IS NULL OR "Origin_GPS_Latitude" BETWEEN -90 AND 90$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'DELIVERY_SESSION';
    v_name := 'ck_session_origin_longitude';
    v_expr := $check$"Origin_GPS_Longitude" IS NULL OR "Origin_GPS_Longitude" BETWEEN -180 AND 180$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'DELIVERY_SESSION';
    v_name := 'ck_session_origin_accuracy';
    v_expr := $check$"Origin_GPS_Accuracy_m" IS NULL OR "Origin_GPS_Accuracy_m" >= 0$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'DELIVERY_SESSION';
    v_name := 'ck_session_gps_source';
    v_expr := $check$"GPS_Source_Type" IS NULL OR "GPS_Source_Type" IN ('DEVICE','SIMULATED')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'DELIVERY_SESSION';
    v_name := 'ck_session_status';
    v_expr := $check$"Session_Status" IN ('NEW','READY','RUNNING','PAUSED','COMPLETED','NO_ROUTE')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'DELIVERY_SESSION';
    v_name := 'ck_session_confirmation_status';
    v_expr := $check$"Confirmation_Status" IN ('PENDING','CONFIRMED')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'DELIVERY_SESSION';
    v_name := 'ck_session_confirmed_after_new';
    v_expr := $check$"Session_Status"='NEW' OR "Confirmation_Status"='CONFIRMED'$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'DELIVERY_SESSION';
    v_name := 'ck_session_running_has_baseline';
    v_expr := $check$"Session_Status" <> 'RUNNING' OR "Baseline_Route_ID" IS NOT NULL$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'PARAMETER_SNAPSHOT';
    v_name := 'ck_parameter_snapshot_gps_source';
    v_expr := $check$"GPS_Source_Type" IS NULL OR "GPS_Source_Type" IN ('DEVICE','SIMULATED')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'PARAMETER_SNAPSHOT';
    v_name := 'ck_parameter_snapshot_gps_source_required';
    v_expr := $check$("GPS_Sample_ID" IS NULL AND "Reroute_Run_ID" IS NULL) OR "GPS_Source_Type" IS NOT NULL$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'PARAMETER_SNAPSHOT';
    v_name := 'ck_parameter_snapshot_accuracy';
    v_expr := $check$"GPS_Accuracy_Threshold_m" >= 0$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'PARAMETER_SNAPSHOT';
    v_name := 'ck_parameter_snapshot_max_age';
    v_expr := $check$"GPS_Sample_Max_Age_s" > 0$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'GRAPH_VERSION';
    v_name := 'ck_graph_version_status';
    v_expr := $check$"Status" IN ('DRAFT','FIXED')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'OSM_NODE';
    v_name := 'ck_osm_node_latitude';
    v_expr := $check$"Latitude" BETWEEN -90 AND 90$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'OSM_NODE';
    v_name := 'ck_osm_node_longitude';
    v_expr := $check$"Longitude" BETWEEN -180 AND 180$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'OSM_EDGE';
    v_name := 'ck_osm_edge_length_nonnegative';
    v_expr := $check$"Length_m" >= 0$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'HISTORICAL_MAPPING';
    v_name := 'ck_hist_mapping_scope_pair';
    v_expr := $check$(("Mapping_Scope"='LOCATION_SCENARIO_EDGE' AND "Scenario_ID" IS NOT NULL AND "Historical_Event_ID" IS NULL) OR ("Mapping_Scope"='EVENT_EDGE' AND "Historical_Event_ID" IS NOT NULL))$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'HISTORICAL_MAPPING';
    v_name := 'ck_hist_mapping_graph_status';
    v_expr := $check$"Graph_Check_Status" IN ('PASS','FAIL','PENDING')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'HISTORICAL_MAPPING';
    v_name := 'ck_hist_mapping_field_status';
    v_expr := $check$"Field_Verification_Status" IN ('OPEN','PENDING','VERIFIED')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'HISTORICAL_MAPPING';
    v_name := 'ck_hist_mapping_advisory_flag';
    v_expr := $check$"Historical_Advisory_Flag" IN ('HISTORICAL_ADVISORY','KEEP_IN_BASE_GRAPH')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'HISTORICAL_MAPPING';
    v_name := 'ck_hist_mapping_alert_flag';
    v_expr := $check$"Flagged_For_Historical_Alert" IN ('YES','NO')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'SESSION_STATUS_TRANSITION_LOG';
    v_name := 'ck_session_transition_new_status';
    v_expr := $check$"New_Status" IN ('NEW','READY','RUNNING','PAUSED','COMPLETED','NO_ROUTE')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'SESSION_STATUS_TRANSITION_LOG';
    v_name := 'ck_session_transition_previous_status';
    v_expr := $check$"Previous_Status" IS NULL OR "Previous_Status" IN ('NEW','READY','RUNNING','PAUSED','COMPLETED','NO_ROUTE')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'SESSION_STATUS_TRANSITION_LOG';
    v_name := 'ck_session_transition_elapsed_nonnegative';
    v_expr := $check$"Elapsed_ms" >= 0$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'METRIC_LOG';
    v_name := 'ck_metric_log_type';
    v_expr := $check$"Metric_Type" IN ('SESSION_CREATE','BASELINE_ROUTING','GPS_SIMULATION','ALERT_EVALUATION','REROUTING')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'METRIC_LOG';
    v_name := 'ck_metric_log_time_order';
    v_expr := $check$"Finished_At" >= "Started_At"$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'METRIC_LOG';
    v_name := 'ck_metric_log_elapsed_nonnegative';
    v_expr := $check$"Elapsed_ms" >= 0$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'ALERT_LOG';
    v_name := 'ck_alert_evaluation_status';
    v_expr := $check$"Alert_Evaluation_Status" IN ('EVALUATED','NOT_EVALUATED')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'ALERT_LOG';
    v_name := 'ck_alert_state_values';
    v_expr := $check$"Alert_State" IS NULL OR "Alert_State" IN ('NO_ALERT','APPROACHING_HISTORICAL_EDGE','ON_HISTORICAL_EDGE')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'ALERT_LOG';
    v_name := 'ck_alert_type_historical_only';
    v_expr := $check$"Alert_Type" IS NULL OR "Alert_Type"='HISTORICAL'$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'ALERT_LOG';
    v_name := 'ck_alert_not_evaluated_state';
    v_expr := $check$"Alert_Evaluation_Status" <> 'NOT_EVALUATED' OR ("Alert_State" IS NULL AND "Review_Message" IS NOT NULL)$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'ALERT_LOG';
    v_name := 'ck_alert_delivery_status';
    v_expr := $check$"Alert_Delivery_Status" IN ('SENT','SUPPRESSED_DUPLICATE','NOT_SENT')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'ALERT_LOG';
    v_name := 'ck_alert_state_delivery_consistency';
    v_expr := $check$(("Alert_State"='NO_ALERT' AND "Alert_Type" IS NULL AND "Alert_Delivery_Status"='NOT_SENT') OR ("Alert_Evaluation_Status"='NOT_EVALUATED' AND "Alert_State" IS NULL AND "Alert_Type" IS NULL AND "Alert_Delivery_Status"='NOT_SENT') OR ("Alert_State" IN ('APPROACHING_HISTORICAL_EDGE','ON_HISTORICAL_EDGE') AND "Alert_Delivery_Status" IN ('SENT','SUPPRESSED_DUPLICATE')) OR ("Alert_State" IS NULL AND "Alert_Evaluation_Status"='EVALUATED'))$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'ALERT_LOG';
    v_name := 'ck_alert_subject_type';
    v_expr := $check$"Alert_Subject_Type" IN ('EVENT','LOCATION_SCENARIO')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'ALERT_LOG';
    v_name := 'ck_alert_on_edge_has_edge';
    v_expr := $check$"Alert_State" <> 'ON_HISTORICAL_EDGE' OR "Edge_ID" IS NOT NULL$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'REROUTE_TRIGGER';
    v_name := 'ck_reroute_trigger_alert_state';
    v_expr := $check$"Alert_State" IN ('APPROACHING_HISTORICAL_EDGE','ON_HISTORICAL_EDGE')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'REROUTE_TRIGGER';
    v_name := 'ck_reroute_trigger_status';
    v_expr := $check$"Trigger_Status" IN ('SENT','COMPLETED','REJECTED')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'ROUTE_DECISION_LOG';
    v_name := 'ck_route_decision_value';
    v_expr := $check$"Decision" IN ('KEEP','SWITCH')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'ROUTE_DECISION_LOG';
    v_name := 'ck_route_switch_has_selected_route';
    v_expr := $check$"Decision" <> 'SWITCH' OR "Selected_Route_ID" IS NOT NULL$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'ROUTE_DECISION_LOG';
    v_name := 'ck_route_decision_status';
    v_expr := $check$"Decision_Status" IN ('ACCEPTED','REJECTED_STALE','REJECTED_INVALID')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'ROUTE_DECISION_LOG';
    v_name := 'ck_route_commit_status';
    v_expr := $check$"Commit_Status" IN ('NOT_REQUIRED','SUCCESS','FAILED')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'ROUTE_DECISION_LOG';
    v_name := 'ck_route_keep_not_required';
    v_expr := $check$"Decision" <> 'KEEP' OR "Commit_Status"='NOT_REQUIRED'$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'ROUTE_KPI';
    v_name := 'ck_route_kpi_avoidance_status';
    v_expr := $check$"Planned_Avoidance_Status" IN ('AVOIDED','PARTIAL','NOT_AVOIDED','N/A')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'ROUTE_KPI';
    v_name := 'ck_route_kpi_na_reason';
    v_expr := $check$NOT "Is_Not_Applicable" OR "NA_Reason" IS NOT NULL$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'KPI_REPORT_SNAPSHOT';
    v_name := 'ck_kpi_report_format';
    v_expr := $check$"Report_Format" IN ('JSON','CSV')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'KPI_REPORT_METRIC';
    v_name := 'ck_kpi_report_percentiles_nonnegative_order';
    v_expr := $check$("P50" IS NULL OR "P50" >= 0) AND ("P95" IS NULL OR "P95" >= 0) AND ("P50" IS NULL OR "P95" IS NULL OR "P95" >= "P50")$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'KPI_REPORT_METRIC';
    v_name := 'ck_kpi_report_na_values';
    v_expr := $check$NOT "Is_Not_Applicable" OR ("Metric_Value" IS NULL AND "Run_Count" IS NULL AND "P50" IS NULL AND "P95" IS NULL AND "Note" IS NOT NULL)$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'REPLAY_PACKAGE';
    v_name := 'ck_replay_validation_result';
    v_expr := $check$"Validation_Result" IN ('PASS','FAIL')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'ROUTE';
    v_name := 'ck_route_kind';
    v_expr := $check$"Route_Kind" IN ('BASELINE','CANDIDATE')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'ROUTE';
    v_name := 'ck_route_status';
    v_expr := $check$"Route_Status" IN ('VALID','INVALIDATED','SUPERSEDED')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'ROUTE';
    v_name := 'ck_route_origin_type';
    v_expr := $check$"Origin_Type" IN ('NODE','MID_EDGE')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'ROUTE';
    v_name := 'ck_route_origin_node_or_virtual';
    v_expr := $check$(("Origin_Type"='NODE' AND "Origin_Node_ID" IS NOT NULL) OR ("Origin_Type"='MID_EDGE' AND "Origin_Virtual_Origin_ID" IS NOT NULL))$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'ROUTE';
    v_name := 'ck_route_total_cost_nonnegative';
    v_expr := $check$"Total_Cost" >= 0$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'ROUTE_EDGE';
    v_name := 'ck_route_edge_segment_length';
    v_expr := $check$"Segment_Length_m" >= 0$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'ROUTE_EDGE';
    v_name := 'ck_route_edge_residual_has_original';
    v_expr := $check$NOT "Is_Residual_Segment" OR "Original_Edge_ID" IS NOT NULL$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'CANDIDATE_SNAPSHOT';
    v_name := 'ck_candidate_snapshot_avoid_search_result';
    v_expr := $check$"Avoid_Search_Result" IN ('AVOID_ROUTE_FOUND','NO_AVOID_ROUTE_FOUND','NO_AVOID_EDGE_SELECTED','NOT_EVALUATED')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'CANDIDATE_SNAPSHOT';
    v_name := 'ck_candidate_snapshot_origin_type';
    v_expr := $check$"Current_Origin_Type" IN ('NODE','MID_EDGE')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'CANDIDATE_SNAPSHOT';
    v_name := 'ck_candidate_snapshot_origin_xor';
    v_expr := $check$(("Current_Origin_Type"='NODE' AND "Current_Origin_Node_ID" IS NOT NULL AND "Current_Origin_Virtual_Origin_ID" IS NULL) OR ("Current_Origin_Type"='MID_EDGE' AND "Current_Origin_Virtual_Origin_ID" IS NOT NULL AND "Current_Origin_Node_ID" IS NULL))$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'CANDIDATE_ROUTE';
    v_name := 'ck_candidate_route_type';
    v_expr := $check$"Route_Type" IN ('CURRENT','ALTERNATIVE')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'CANDIDATE_ROUTE';
    v_name := 'ck_candidate_route_source';
    v_expr := $check$"Candidate_Source" IN ('CURRENT_PINNED','YEN','AVOID_DIJKSTRA')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'CANDIDATE_ROUTE';
    v_name := 'ck_candidate_route_avoidance_status';
    v_expr := $check$"Avoidance_Status" IN ('AVOIDS_SELECTED_HISTORICAL_EDGES','PARTIAL_CURRENT_EDGE','STILL_CONTAINS_SELECTED_HISTORICAL_EDGES')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'CANDIDATE_ROUTE';
    v_name := 'ck_candidate_route_exposure_status';
    v_expr := $check$"Exposure_Status" IN ('MATCHED_HISTORICAL_RECORD','NO_MATCHING_HISTORICAL_RECORD','NOT_EVALUATED')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'CANDIDATE_ROUTE';
    v_name := 'ck_candidate_route_exposure_ratio';
    v_expr := $check$"Exposure_Ratio" BETWEEN 0 AND 1$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'SIMULATION_STATE';
    v_name := 'ck_simulation_state_values';
    v_expr := $check$"Simulation_State" IN ('IDLE','RUNNING','PAUSED','COMPLETED')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'GPS_SAMPLE';
    v_name := 'ck_gps_sample_source_type';
    v_expr := $check$"Source_Type" IN ('DEVICE','SIMULATED')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'GPS_SAMPLE';
    v_name := 'ck_gps_sample_latitude';
    v_expr := $check$"Latitude" BETWEEN -90 AND 90$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'GPS_SAMPLE';
    v_name := 'ck_gps_sample_longitude';
    v_expr := $check$"Longitude" BETWEEN -180 AND 180$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'GPS_SAMPLE';
    v_name := 'ck_gps_sample_accuracy';
    v_expr := $check$"Accuracy_m" IS NULL OR "Accuracy_m" >= 0$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'GPS_SAMPLE';
    v_name := 'ck_gps_sample_legacy_sim_fields';
    v_expr := $check$(("Source_Type"='SIMULATED' AND "GPS_Sim_Timestamp" IS NOT NULL AND "GPS_Sim_Lat" IS NOT NULL AND "GPS_Sim_Lon" IS NOT NULL) OR ("Source_Type"='DEVICE' AND "GPS_Sim_Timestamp" IS NULL AND "GPS_Sim_Lat" IS NULL AND "GPS_Sim_Lon" IS NULL))$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'GPS_SAMPLE';
    v_name := 'ck_gps_sample_map_match_status';
    v_expr := $check$"GPS_MapMatch_Status" IN ('VERIFIED','LOW_CONFIDENCE','UNMATCHED')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'GPS_SAMPLE';
    v_name := 'ck_gps_sample_current_origin_type';
    v_expr := $check$"Current_Origin_Type" IS NULL OR "Current_Origin_Type" IN ('NODE','MID_EDGE')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'GPS_SAMPLE';
    v_name := 'ck_gps_sample_origin_match_xor';
    v_expr := $check$(("GPS_MapMatch_Status"='UNMATCHED' AND "Current_Origin_Type" IS NULL AND "Matched_Node_ID" IS NULL AND "Current_Edge_ID" IS NULL) OR ("GPS_MapMatch_Status"<>'UNMATCHED' AND (("Current_Origin_Type"='NODE' AND "Matched_Node_ID" IS NOT NULL AND "Current_Edge_ID" IS NULL) OR ("Current_Origin_Type"='MID_EDGE' AND "Current_Edge_ID" IS NOT NULL AND "Matched_Node_ID" IS NULL))))$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'GPS_SAMPLE';
    v_name := 'ck_gps_sample_progress';
    v_expr := $check$"Progress" IS NULL OR "Progress" BETWEEN 0 AND 1$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'VIRTUAL_ORIGIN';
    v_name := 'ck_virtual_origin_progress';
    v_expr := $check$"Progress" BETWEEN 0 AND 1$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'VIRTUAL_ORIGIN';
    v_name := 'ck_virtual_origin_remaining_length';
    v_expr := $check$"Remaining_Length_m" >= 0$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'REROUTE_RUN';
    v_name := 'ck_reroute_run_status';
    v_expr := $check$"Run_Status" IN ('STARTED','RUNNING','COMPLETED','FAILED','CANCELLED')$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;

    v_table := 'REROUTE_RUN';
    v_name := 'ck_reroute_run_finished_after_started';
    v_expr := $check$"Finished_At" IS NULL OR "Finished_At" >= "Started_At"$check$;
    IF to_regclass(format('%I.%I', 'public', v_table)) IS NULL THEN
        RAISE EXCEPTION 'Required table public.% does not exist', v_table;
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = v_table
          AND c.conname = v_name
          AND c.contype = 'c'
    ) THEN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                       'public', v_table, v_name, v_expr);
    END IF;
END
$migration$;

COMMIT;

-- Post-run audit: number of CHECK constraints now installed on business tables.
SELECT
    COUNT(*) AS total_check_constraints,
    COUNT(DISTINCT con.conrelid) AS tables_with_check,
    COUNT(*) FILTER (WHERE con.convalidated) AS validated_check_constraints,
    COUNT(*) FILTER (WHERE NOT con.convalidated) AS not_validated_check_constraints
FROM pg_constraint con
JOIN pg_class t ON t.oid = con.conrelid
JOIN pg_namespace n ON n.oid = t.relnamespace
WHERE n.nspname = 'public'
  AND t.relkind = 'r'
  AND t.relname <> 'spatial_ref_sys'
  AND con.contype = 'c';

