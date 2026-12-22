-- ResilientLog | Reference seed aligned to Dataset v1.6 / Physical Data Model
-- PostgreSQL 16 + PostGIS 3.4
--
-- PURPOSE
--   Seed only reference records whose values are explicitly present in the
--   current workbook/design. This script does NOT fabricate unresolved model
--   parameters, map-match rules, reference speeds, route rankings or GPS config.
--
-- SAFETY
--   - No CREATE/ALTER/DROP, UPDATE, DELETE, TRUNCATE or OSM import.
--   - Existing IDs with different values cause an exception; nothing is overwritten.
--   - Inserts are idempotent when existing records exactly match.
--   - Review this file and run it manually against the intended database.
--
-- GRAPH
--   OSM_BinhTan_20261207 is expected to have been imported already.
--   Do NOT rerun 06D OSM import.

BEGIN;

DO $seed$
DECLARE
    v_count integer;
BEGIN
    -- Verify the already-loaded graph snapshot; do not modify it.
    SELECT COUNT(*) INTO v_count
    FROM public."GRAPH_VERSION"
    WHERE "Graph_Version" = 'OSM_BinhTan_20261207';

    IF v_count <> 1 THEN
        RAISE EXCEPTION
          'Expected GRAPH_VERSION OSM_BinhTan_20261207 exactly once; found %.',
          v_count;
    END IF;

    -- Dataset version: workbook explicitly identifies v1.6 dated 01/12/2026.
    IF EXISTS (
        SELECT 1
        FROM public."DATASET_VERSION"
        WHERE "Dataset_Version" = 'RL_DATASET_V1_6'
          AND (
              "Release_Date" IS DISTINCT FROM DATE '2026-12-01'
              OR "Workbook_File" IS DISTINCT FROM 'ResilientLog_Dataset_chinh(3).xlsx'
              OR "Description" IS DISTINCT FROM
                 'Dataset v1.6. Historical flood evidence and OSM mapping context; does not represent live road or flood status.'
          )
    ) THEN
        RAISE EXCEPTION
          'RL_DATASET_V1_6 already exists with different metadata. Review manually; no overwrite performed.';
    END IF;

    INSERT INTO public."DATASET_VERSION"
        ("Dataset_Version", "Release_Date", "Workbook_File", "Description")
    SELECT
        'RL_DATASET_V1_6',
        DATE '2026-12-01',
        'ResilientLog_Dataset_chinh(3).xlsx',
        'Dataset v1.6. Historical flood evidence and OSM mapping context; does not represent live road or flood status.'
    WHERE NOT EXISTS (
        SELECT 1 FROM public."DATASET_VERSION"
        WHERE "Dataset_Version" = 'RL_DATASET_V1_6'
    );

    -- Algorithm names follow the v1.6 MVP design: Dijkstra baseline + Yen candidates.
    IF EXISTS (
        SELECT 1
        FROM public."ALGORITHM_VERSION"
        WHERE "Algorithm_Version" = 'RL_DIJKSTRA_YEN_MVP_1'
          AND (
              "Baseline_Algorithm" IS DISTINCT FROM 'DIJKSTRA'
              OR "Alternative_Algorithm" IS DISTINCT FROM 'YEN'
              OR "Description" IS DISTINCT FROM
                 'MVP routing design v1.6: Dijkstra baseline and Yen alternative candidates. This reference record does not assert that all risk assessment, ranking, GPS simulation or rerouting functions are implemented.'
              OR "Released_At" IS DISTINCT FROM TIMESTAMPTZ '2026-12-01 00:00:00+07'
          )
    ) THEN
        RAISE EXCEPTION
          'RL_DIJKSTRA_YEN_MVP_1 already exists with different metadata. Review manually; no overwrite performed.';
    END IF;

    INSERT INTO public."ALGORITHM_VERSION"
        ("Algorithm_Version", "Baseline_Algorithm", "Alternative_Algorithm",
         "Description", "Released_At")
    SELECT
        'RL_DIJKSTRA_YEN_MVP_1',
        'DIJKSTRA',
        'YEN',
        'MVP routing design v1.6: Dijkstra baseline and Yen alternative candidates. This reference record does not assert that all risk assessment, ranking, GPS simulation or rerouting functions are implemented.',
        TIMESTAMPTZ '2026-12-01 00:00:00+07'
    WHERE NOT EXISTS (
        SELECT 1 FROM public."ALGORITHM_VERSION"
        WHERE "Algorithm_Version" = 'RL_DIJKSTRA_YEN_MVP_1'
    );

    -- Scenario metadata copied from Scenario_Summary / Kich_ban_de_xuat.
    -- Edge IDs and historical mapping rows are intentionally NOT inserted here.
    IF EXISTS (
        SELECT 1
        FROM public."SCENARIO"
        WHERE "Scenario_ID" IN ('SC-01','SC-02','SC-03','SC-04','SC-05','SC-06')
          AND (
              ("Scenario_ID" = 'SC-01' AND (
                  "Ten_kich_ban" IS DISTINCT FROM 'Giao lộ Hồ Học Lãm × Võ Văn Kiệt – vị trí từng ghi nhận ngập'
                  OR "Loai_kich_ban" IS DISTINCT FROM 'HISTORICAL_ADVISORY'
                  OR "Vai_tro_trong_MVP" IS DISTINCT FROM 'HISTORICAL_ADVISORY'
              ))
              OR
              ("Scenario_ID" = 'SC-02' AND (
                  "Ten_kich_ban" IS DISTINCT FROM 'Hành lang Võ Văn Kiệt (Hồ Học Lãm → An Dương Vương) – vị trí từng ghi nhận ngập'
                  OR "Loai_kich_ban" IS DISTINCT FROM 'HISTORICAL_ADVISORY'
                  OR "Vai_tro_trong_MVP" IS DISTINCT FROM 'HISTORICAL_ADVISORY'
              ))
              OR
              ("Scenario_ID" = 'SC-03' AND (
                  "Ten_kich_ban" IS DISTINCT FROM 'Hành lang Lê Cơ (Võ Văn Kiệt → Kinh Dương Vương) – vị trí từng ghi nhận ngập'
                  OR "Loai_kich_ban" IS DISTINCT FROM 'HISTORICAL_ADVISORY'
                  OR "Vai_tro_trong_MVP" IS DISTINCT FROM 'HISTORICAL_ADVISORY'
              ))
              OR
              ("Scenario_ID" = 'SC-04' AND (
                  "Ten_kich_ban" IS DISTINCT FROM 'Đường số 17A trước AEON Mall Bình Tân – vị trí từng ghi nhận ngập'
                  OR "Loai_kich_ban" IS DISTINCT FROM 'HISTORICAL_ADVISORY'
                  OR "Vai_tro_trong_MVP" IS DISTINCT FROM 'HISTORICAL_ADVISORY'
              ))
              OR
              ("Scenario_ID" = 'SC-05' AND (
                  "Ten_kich_ban" IS DISTINCT FROM 'Quốc lộ 1 gần vòng xoay An Lạc – vị trí từng ghi nhận ngập'
                  OR "Loai_kich_ban" IS DISTINCT FROM 'HISTORICAL_ADVISORY'
                  OR "Vai_tro_trong_MVP" IS DISTINCT FROM 'HISTORICAL_ADVISORY'
              ))
              OR
              ("Scenario_ID" = 'SC-06' AND (
                  "Ten_kich_ban" IS DISTINCT FROM 'Tổ hợp kiểm thử nhiều vị trí lịch sử: SC-01 + SC-02 + SC-03'
                  OR "Loai_kich_ban" IS DISTINCT FROM 'COMBINED_HISTORICAL_ADVISORY'
                  OR "Vai_tro_trong_MVP" IS DISTINCT FROM 'COMBINED_HISTORICAL_ADVISORY'
              ))
          )
    ) THEN
        RAISE EXCEPTION
          'One or more SC-01..SC-06 IDs already exist with different core metadata. Review manually; no overwrite performed.';
    END IF;

    INSERT INTO public."SCENARIO"
        ("Scenario_ID", "Ten_kich_ban", "Loai_kich_ban",
         "Vai_tro_trong_MVP", "Co_so_va_gioi_han",
         "Ghi_chu_pham_vi_va_gioi_han")
    SELECT v.id, v.name, v.kind, v.role, v.basis, v.note
    FROM (VALUES
      (
        'SC-01',
        'Giao lộ Hồ Học Lãm × Võ Văn Kiệt – vị trí từng ghi nhận ngập',
        'HISTORICAL_ADVISORY',
        'HISTORICAL_ADVISORY',
        'LOC-03; start node 11710410699; 3 directed edges / 3 physical segments.',
        '3 cạnh chính quanh node mốc 11710410699; còn 1 nhánh primary_link không tên trong audit chưa đưa vào ứng viên cảnh báo lịch sử; cần xác minh thực địa. Chỉ là tư vấn lịch sử, không phải trạng thái ngập/đóng đường hiện tại.'
      ),
      (
        'SC-02',
        'Hành lang Võ Văn Kiệt (Hồ Học Lãm → An Dương Vương) – vị trí từng ghi nhận ngập',
        'HISTORICAL_ADVISORY',
        'HISTORICAL_ADVISORY',
        'LOC-04; start node 11710410699; end node 366453059; 13 directed edges / 13 physical segments.',
        '13 cạnh chính Võ Văn Kiệt là ứng viên cảnh báo lịch sử; 2 connector được giữ nguyên trong graph cơ sở và không tính vào phạm vi tác động. Node cuối là ứng viên, cần xác nhận.'
      ),
      (
        'SC-03',
        'Hành lang Lê Cơ (Võ Văn Kiệt → Kinh Dương Vương) – vị trí từng ghi nhận ngập',
        'HISTORICAL_ADVISORY',
        'HISTORICAL_ADVISORY',
        'LOC-10; start node 5735376936; end node 6726995505; 39 directed edges / 25 physical segments.',
        '25 đoạn vật lý, 885.98 m; 14 đoạn hai chiều đã bổ sung cạnh ngược chiều; đầu-cuối và ranh giới hành lang vẫn cần xác minh thực địa.'
      ),
      (
        'SC-04',
        'Đường số 17A trước AEON Mall Bình Tân – vị trí từng ghi nhận ngập',
        'HISTORICAL_ADVISORY',
        'HISTORICAL_ADVISORY',
        'LOC-13; start node 5797451824; end node 11045868731; 16 directed edges / 8 physical segments.',
        '8 đoạn vật lý, 16 cạnh có hướng trên OSM Way 169081609; phạm vi mặt tiền được chọn từ ứng viên OSM/ảnh vệ tinh, cần xác minh thực địa.'
      ),
      (
        'SC-05',
        'Quốc lộ 1 gần vòng xoay An Lạc – vị trí từng ghi nhận ngập',
        'HISTORICAL_ADVISORY',
        'HISTORICAL_ADVISORY',
        'LOC-09; component starts 2242412994 and 5758104218; component ends 5758104203 and 2242412982; 11 directed edges / 11 physical segments.',
        '11 cạnh một chiều trên 2 cụm riêng: C1 6 cạnh/75.62 m, C2 5 cạnh/84.74 m. Đây là phạm vi mô phỏng lựa chọn gần vòng xoay, không phải một chuỗi liên tục duy nhất; cần xác minh thực địa.'
      ),
      (
        'SC-06',
        'Tổ hợp kiểm thử nhiều vị trí lịch sử: SC-01 + SC-02 + SC-03',
        'COMBINED_HISTORICAL_ADVISORY',
        'COMBINED_HISTORICAL_ADVISORY',
        'LOC-03, LOC-04, LOC-10; kế thừa SC-01/SC-02/SC-03; 54 directed edges / 40 physical segments.',
        '54 Edge duy nhất trên 40 đoạn vật lý; gồm các ứng viên cảnh báo lịch sử của SC-01/02/03. Đã thêm 14 Edge ngược chiều của các đoạn SC-03 hai chiều; 2 connector SC-02 giữ nguyên. GraphML validation không đồng nghĩa xác minh thực địa.'
      )
    ) AS v(id, name, kind, role, basis, note)
    WHERE NOT EXISTS (
        SELECT 1 FROM public."SCENARIO" s WHERE s."Scenario_ID" = v.id
    );
END
$seed$;

COMMIT;

-- READ-ONLY POST-CHECKS
SELECT 'DATASET_VERSION' AS table_name, COUNT(*) AS rows
FROM public."DATASET_VERSION"
WHERE "Dataset_Version" = 'RL_DATASET_V1_6'
UNION ALL
SELECT 'ALGORITHM_VERSION', COUNT(*)
FROM public."ALGORITHM_VERSION"
WHERE "Algorithm_Version" = 'RL_DIJKSTRA_YEN_MVP_1'
UNION ALL
SELECT 'SCENARIO', COUNT(*)
FROM public."SCENARIO"
WHERE "Scenario_ID" IN ('SC-01','SC-02','SC-03','SC-04','SC-05','SC-06');

-- Deliberately not seeded by this script:
--   MAPMATCH_RULE_VERSION: confidence threshold is not fixed in v1.6 design.
--   COST_CONFIG / REFERENCE_SPEED: road-class speeds are explicitly undecided.
--   RANKING_RULE: ranking rule is versioned in design but exact ranking formula
--                 and tie-break policy are not specified as finalized values.
--   CONFIG_SET: requires the above references plus exact GPS/simulation,
--               debounce/cooldown, avoidance/exposure and policy parameters.
--   SCENARIO_LOCATION / SCENARIO_COMPONENT / HISTORICAL_MAPPING:
--                 separate mapping/import process; do not infer or synthesize
--                 relationships from summary text alone.
