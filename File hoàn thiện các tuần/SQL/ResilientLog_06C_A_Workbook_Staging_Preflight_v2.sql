-- ResilientLog 06C-A | Workbook-derived staging and validation only
-- Source: ResilientLog_Dataset_chinh.xlsx (30 sheets; workbook package repaired in a working copy only)
-- This script creates TEMP staging tables only. It does NOT INSERT into OSM_NODE / OSM_EDGE.
-- Coordinates are loaded only for the 17 nodes explicitly listed in Node_SC01_25m.
-- Edge geometry is intentionally omitted: the workbook does not provide complete per-edge geometry.

BEGIN;
CREATE TEMP TABLE stg_osm_node_sc01 (
  node_id text PRIMARY KEY, latitude_wgs84 double precision NOT NULL, longitude_wgs84 double precision NOT NULL,
  distance_to_reference_m double precision, street_count integer, highway_tag text,
  is_reference_node boolean, review_note text
) ON COMMIT DROP;
CREATE TEMP TABLE stg_osm_edge_candidates (
  edge_id text PRIMARY KEY, from_node text NOT NULL, to_node text NOT NULL, osm_way_id text,
  road_name text, road_type text, length_m double precision, oneway boolean,
  source_sheet text NOT NULL, historical_flag text, alert_flag text, role text, in_sc06_validated boolean NOT NULL
) ON COMMIT DROP;

-- 17 node records exactly as present in Node_SC01_25m
INSERT INTO stg_osm_node_sc01 VALUES ('11710410699', 10.7222212, 106.6110571, 0, 4, NULL, TRUE, 'Node mốc theo tọa độ tham chiếu trong Colab.');
INSERT INTO stg_osm_node_sc01 VALUES ('12776948859', 10.7222641, 106.6110294, 5.63, 2, 'crossing', FALSE, 'Node thuộc cụm giao lộ lân cận; không tự xem là điểm ngập.');
INSERT INTO stg_osm_node_sc01 VALUES ('6786548527', 10.7222606, 106.611128, 8.896, 2, 'traffic_signals', FALSE, 'Node thuộc cụm giao lộ lân cận; không tự xem là điểm ngập.');
INSERT INTO stg_osm_node_sc01 VALUES ('2358218247', 10.7221769, 106.610965, 11.203, 4, NULL, FALSE, 'Node thuộc cụm giao lộ lân cận; không tự xem là điểm ngập.');
INSERT INTO stg_osm_node_sc01 VALUES ('11710410708', 10.7221351, 106.6111148, 11.425, 4, NULL, FALSE, 'Node thuộc cụm giao lộ lân cận; không tự xem là điểm ngập.');
INSERT INTO stg_osm_node_sc01 VALUES ('12776948858', 10.7222179, 106.6109391, 12.913, 2, 'crossing', FALSE, 'Node thuộc cụm giao lộ lân cận; không tự xem là điểm ngập.');
INSERT INTO stg_osm_node_sc01 VALUES ('12776948866', 10.7222762, 106.611162, 12.988, 2, 'traffic_signals', FALSE, 'Node thuộc cụm giao lộ lân cận; không tự xem là điểm ngập.');
INSERT INTO stg_osm_node_sc01 VALUES ('12776948846', 10.722343, 106.611101, 14.303, 2, 'crossing', FALSE, 'Node thuộc cụm giao lộ lân cận; không tự xem là điểm ngập.');
INSERT INTO stg_osm_node_sc01 VALUES ('6786548531', 10.7222403, 106.6109249, 14.614, 2, 'traffic_signals', FALSE, 'Node thuộc cụm giao lộ lân cận; không tự xem là điểm ngập.');
INSERT INTO stg_osm_node_sc01 VALUES ('12776948854', 10.7223574, 106.6110475, 15.102, 2, NULL, FALSE, 'Node thuộc cụm giao lộ lân cận; không tự xem là điểm ngập.');
INSERT INTO stg_osm_node_sc01 VALUES ('6786548536', 10.7221698, 106.6111853, 15.132, 2, 'traffic_signals', FALSE, 'Node thuộc cụm giao lộ lân cận; không tự xem là điểm ngập.');
INSERT INTO stg_osm_node_sc01 VALUES ('1516822791', 10.7220881, 106.6110193, 15.292, 4, NULL, FALSE, 'Node thuộc cụm giao lộ lân cận; không tự xem là điểm ngập.');
INSERT INTO stg_osm_node_sc01 VALUES ('12776948852', 10.7223402, 106.6111751, 18.435, 2, NULL, FALSE, 'Node thuộc cụm giao lộ lân cận; không tự xem là điểm ngập.');
INSERT INTO stg_osm_node_sc01 VALUES ('12776948867', 10.7221858, 106.611222, 18.458, 2, 'traffic_signals', FALSE, 'Node thuộc cụm giao lộ lân cận; không tự xem là điểm ngập.');
INSERT INTO stg_osm_node_sc01 VALUES ('4703235747', 10.7222402, 106.6108497, 22.784, 2, NULL, FALSE, 'Node thuộc cụm giao lộ lân cận; không tự xem là điểm ngập.');
INSERT INTO stg_osm_node_sc01 VALUES ('12776948848', 10.7222016, 106.6108458, 23.215, 2, 'crossing', FALSE, 'Node thuộc cụm giao lộ lân cận; không tự xem là điểm ngập.');
INSERT INTO stg_osm_node_sc01 VALUES ('12776948849', 10.72228, 106.6108458, 24.011, 2, NULL, FALSE, 'Node thuộc cụm giao lộ lân cận; không tự xem là điểm ngập.');

-- Consolidated directed edge candidates: 105 unique Edge_IDs from Scenario_Edge_Detail + SC01 audit + SC02 connectors
INSERT INTO stg_osm_edge_candidates VALUES ('10565756902-5416576527-0', '10565756902', '5416576527', '1040166726', 'Đường Lê Cơ', 'tertiary', 20.885362991252254, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Forward direction - corridor path', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('10565756902-8359481483-0', '10565756902', '8359481483', '1040166726', 'Đường Lê Cơ', 'tertiary', 37.44838795836138, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Reverse direction of two-way Lê Cơ segment', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('11045868731-6732723993-0', '11045868731', '6732723993', '169081609', 'Đường số 17A', 'residential', 4.042713211578792, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Frontage segment candidate', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('11710410699-12776948859-0', '11710410699', '12776948859', '1381049839', 'Hồ Học Lãm', 'secondary', 5.649259, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Core intersection candidate', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('11710410699-2358218247-0', '11710410699', '2358218247', '1276098364', 'Võ Văn Kiệt', 'primary', 11.203308, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Core intersection candidate', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('11710410707-11710410708-0', '11710410707', '11710410708', '1259585595', '(không có tên trong OSM)', 'trunk_link', 18.667, TRUE, 'Ra_soat_edge_SC01', NULL, NULL, NULL, FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('11710410707-6786548535-0', '11710410707', '6786548535', '1259586399', 'Võ Văn Kiệt', 'trunk', 21.66, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Main corridor', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('11710410708-11710410699-0', '11710410708', '11710410699', '1267886081', '(không có tên trong OSM)', 'primary_link', 11.463, TRUE, 'Ra_soat_edge_SC01', NULL, NULL, NULL, FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('11710410708-1516822791-0', '11710410708', '1516822791', '1267886080', 'Võ Văn Kiệt', 'trunk', 11.669, TRUE, 'Ra_soat_edge_SC01', NULL, NULL, NULL, FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('11775251458-6786560407-0', '11775251458', '6786560407', '1259586399', 'Võ Văn Kiệt', 'trunk', 367.97, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Main corridor', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('11978436047-1802527565-0', '11978436047', '1802527565', '169081609', 'Đường số 17A', 'residential', 2.1783743861224965, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Frontage segment candidate', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('11978436047-5797544675-0', '11978436047', '5797544675', '169081609', 'Đường số 17A', 'residential', 4.704174314628733, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Frontage segment candidate', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('12591683966-2212532444-0', '12591683966', '2212532444', '717596068', 'Đường Lê Đức Anh', 'trunk', 20.18928244537248, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'TO_ROUNDABOUT_INBOUND', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('12776948846-12776948854-0', '12776948846', '12776948854', '476899232', '(không có tên trong OSM)', 'primary_link', 6.06, TRUE, 'Ra_soat_edge_SC01', NULL, NULL, NULL, FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('12776948848-4703235748-0', '12776948848', '4703235748', '476899242', '(không có tên trong OSM)', 'primary_link', 5.553, TRUE, 'Ra_soat_edge_SC01', NULL, NULL, NULL, FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('12776948849-4703235747-0', '12776948849', '4703235747', '476899242', '(không có tên trong OSM)', 'primary_link', 4.446, TRUE, 'Ra_soat_edge_SC01', NULL, NULL, NULL, FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('12776948850-6786548531-0', '12776948850', '6786548531', '1381049838', 'Hồ Học Lãm', 'secondary', 32.124, TRUE, 'Ra_soat_edge_SC01', NULL, NULL, NULL, FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('12776948852-12776948846-0', '12776948852', '12776948846', '476899232', '(không có tên trong OSM)', 'primary_link', 8.102, TRUE, 'Ra_soat_edge_SC01', NULL, NULL, NULL, FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('12776948854-4703235735-0', '12776948854', '4703235735', '476899232', '(không có tên trong OSM)', 'primary_link', 17.125, TRUE, 'Ra_soat_edge_SC01', NULL, NULL, NULL, FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('12776948858-2358218247-0', '12776948858', '2358218247', '1381049838', 'Hồ Học Lãm', 'secondary', 5.366, TRUE, 'Ra_soat_edge_SC01', NULL, NULL, NULL, FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('12776948859-4703235735-0', '12776948859', '4703235735', '1381049839', 'Hồ Học Lãm', 'secondary', 23.233, TRUE, 'Ra_soat_edge_SC01', NULL, NULL, NULL, FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('12776948866-6786548527-0', '12776948866', '6786548527', '476899239', 'Võ Văn Kiệt', 'primary', 4.1, TRUE, 'Ra_soat_edge_SC01', NULL, NULL, NULL, FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('12776948867-6786548536-0', '12776948867', '6786548536', '723276606', 'Võ Văn Kiệt', 'trunk', 4.387, TRUE, 'Ra_soat_edge_SC01', NULL, NULL, NULL, FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('12782098565-2358218243-0', '12782098565', '2358218243', '138346649', 'Võ Văn Kiệt', 'trunk', 394.73, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Main corridor', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('12782098599-366453059-0', '12782098599', '366453059', '138346649', 'Võ Văn Kiệt', 'trunk', 10.6, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Main corridor', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('12782098906-6712678086-0', '12782098906', '6712678086', '138346649', 'Võ Văn Kiệt', 'trunk', 2.31, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Main corridor', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('1516822789-11710410707-0', '1516822789', '11710410707', '1259586401', 'Võ Văn Kiệt', 'trunk', 12.19, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Main corridor', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('1516822791-1516822789-0', '1516822791', '1516822789', '723276608', NULL, 'trunk_link', 18.62, TRUE, 'Scenario_Edge_Detail', 'KEEP_IN_BASE_GRAPH', 'NO', 'Connector - retained in routing graph', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('1516822791-6786548534-0', '1516822791', '6786548534', '723276605', 'Võ Văn Kiệt', 'trunk', 18.014, TRUE, 'Ra_soat_edge_SC01', NULL, NULL, NULL, FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('1802527565-11978436047-0', '1802527565', '11978436047', '169081609', 'Đường số 17A', 'residential', 2.1783743861224965, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Frontage segment candidate', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('1802527565-6727444994-0', '1802527565', '6727444994', '169081609', 'Đường số 17A', 'residential', 8.66364105677204, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Frontage segment candidate', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('1852696989-6716241090-0', '1852696989', '6716241090', '174609559', 'Đường Lê Cơ', 'tertiary', 15.743879809731052, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Forward direction - corridor path', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('1852696989-6716241091-0', '1852696989', '6716241091', '174609559', 'Đường Lê Cơ', 'tertiary', 14.3251481342221, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Reverse direction of two-way Lê Cơ segment', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('1852697004-1852697018-0', '1852697004', '1852697018', '174609559', 'Đường Lê Cơ', 'tertiary', 54.79375001247113, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Forward direction - corridor path', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('1852697004-6716241090-0', '1852697004', '6716241090', '174609559', 'Đường Lê Cơ', 'tertiary', 39.122723185668505, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Reverse direction of two-way Lê Cơ segment', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('1852697018-1852697004-0', '1852697018', '1852697004', '174609559', 'Đường Lê Cơ', 'tertiary', 54.79375001247113, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Reverse direction of two-way Lê Cơ segment', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('1852697018-1852697038-0', '1852697018', '1852697038', '174609559', 'Đường Lê Cơ', 'tertiary', 104.52172326321588, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Forward direction - corridor path', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('1852697038-1852697018-0', '1852697038', '1852697018', '174609559', 'Đường Lê Cơ', 'tertiary', 104.52172326321589, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Reverse direction of two-way Lê Cơ segment', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('1852697038-1852697051-0', '1852697038', '1852697051', '174609559', 'Đường Lê Cơ', 'tertiary', 24.95908541474738, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Forward direction - corridor path', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('1852697051-1852697038-0', '1852697051', '1852697038', '174609559', 'Đường Lê Cơ', 'tertiary', 24.95908541474738, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Reverse direction of two-way Lê Cơ segment', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('1852697051-8359481483-0', '1852697051', '8359481483', '1040166726', 'Đường Lê Cơ', 'tertiary', 25.402198614276365, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Forward direction - corridor path', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('2212532444-5735541514-0', '2212532444', '5735541514', '717596068', 'Đường Lê Đức Anh', 'trunk', 12.98465566406693, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'TO_ROUNDABOUT_INBOUND', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('2242412994-4066528710-0', '2242412994', '4066528710', '977793635', 'Đường Lê Đức Anh', 'trunk', 13.638001517504865, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'FROM_ROUNDABOUT_OUTBOUND', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('2242413001-5758104203-0', '2242413001', '5758104203', '977793635', 'Đường Lê Đức Anh', 'trunk', 19.454658743400408, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'FROM_ROUNDABOUT_OUTBOUND', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('2358218243-6740099614-0', '2358218243', '6740099614', '138346649', 'Võ Văn Kiệt', 'trunk', 19.65, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Main corridor', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('2358218247-1516822791-0', '2358218247', '1516822791', '1259585591', NULL, 'primary_link', 11.52, TRUE, 'Scenario_Edge_Detail', 'KEEP_IN_BASE_GRAPH', 'NO', 'Connector - retained in routing graph', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('2358218247-6786548530-0', '2358218247', '6786548530', '606227636', 'Võ Văn Kiệt', 'primary', 16.964, TRUE, 'Ra_soat_edge_SC01', NULL, NULL, NULL, FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('4066528708-6739057332-0', '4066528708', '6739057332', '977793635', 'Đường Lê Đức Anh', 'trunk', 11.49547333268858, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'FROM_ROUNDABOUT_OUTBOUND', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('4066528709-4066528708-0', '4066528709', '4066528708', '977793635', 'Đường Lê Đức Anh', 'trunk', 9.034586217036493, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'FROM_ROUNDABOUT_OUTBOUND', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('4066528710-4066528709-0', '4066528710', '4066528709', '977793635', 'Đường Lê Đức Anh', 'trunk', 10.163930926963555, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'FROM_ROUNDABOUT_OUTBOUND', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('4275357752-6726995505-0', '4275357752', '6726995505', '428437965', 'Đường Lê Cơ', 'tertiary', 4.427939444533891, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Forward direction - corridor path', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('4275357753-4275357752-0', '4275357753', '4275357752', '428437965', 'Đường Lê Cơ', 'tertiary', 105.4842573151788, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Forward direction - corridor path', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('4275357754-4275357753-0', '4275357754', '4275357753', '428437965', 'Đường Lê Cơ', 'tertiary', 17.835312892028128, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Forward direction - corridor path', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('4275357755-4275357754-0', '4275357755', '4275357754', '428437965', 'Đường Lê Cơ', 'tertiary', 75.46031472231334, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Forward direction - corridor path', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('4275364009-9577384069-0', '4275364009', '9577384069', '428437965', 'Đường Lê Cơ', 'tertiary', 13.685105373068126, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Forward direction - corridor path', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('4275364010-4275364009-0', '4275364010', '4275364009', '428437965', 'Đường Lê Cơ', 'tertiary', 23.41334412275932, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Forward direction - corridor path', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('4275364011-4275364010-0', '4275364011', '4275364010', '428437965', 'Đường Lê Cơ', 'tertiary', 39.66191952894655, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Forward direction - corridor path', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('4275364012-4275364011-0', '4275364012', '4275364011', '428437965', 'Đường Lê Cơ', 'tertiary', 54.36290494814909, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Forward direction - corridor path', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('4276171693-5735376937-0', '4276171693', '5735376937', '174609559', 'Đường Lê Cơ', 'tertiary', 31.726329601847524, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Reverse direction of two-way Lê Cơ segment', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('4276171693-6724012232-0', '4276171693', '6724012232', '174609559', 'Đường Lê Cơ', 'tertiary', 8.429645851096598, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Forward direction - corridor path', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('4703235733-12776948866-0', '4703235733', '12776948866', '476899239', 'Võ Văn Kiệt', 'primary', 30.326, TRUE, 'Ra_soat_edge_SC01', NULL, NULL, NULL, FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('4703235734-12776948852-0', '4703235734', '12776948852', '476899232', '(không có tên trong OSM)', 'primary_link', 7.772, TRUE, 'Ra_soat_edge_SC01', NULL, NULL, NULL, FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('4703235738-12776948867-0', '4703235738', '12776948867', '723276606', 'Võ Văn Kiệt', 'trunk', 88.972, TRUE, 'Ra_soat_edge_SC01', NULL, NULL, NULL, FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('4703235746-12776948849-0', '4703235746', '12776948849', '476899242', '(không có tên trong OSM)', 'primary_link', 4.76, TRUE, 'Ra_soat_edge_SC01', NULL, NULL, NULL, FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('4703235747-12776948848-0', '4703235747', '12776948848', '476899242', '(không có tên trong OSM)', 'primary_link', 4.313, TRUE, 'Ra_soat_edge_SC01', NULL, NULL, NULL, FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('5416576527-10565756902-0', '5416576527', '10565756902', '1040166726', 'Đường Lê Cơ', 'tertiary', 20.885362991252258, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Reverse direction of two-way Lê Cơ segment', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('5416576527-9577384063-0', '5416576527', '9577384063', '1040166726', 'Đường Lê Cơ', 'tertiary', 7.0354429627748, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Forward direction - corridor path', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('5735376936-5735376937-0', '5735376936', '5735376937', '604436576', 'Đường Lê Cơ', 'tertiary', 28.68191871622732, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Forward direction - corridor path', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('5735376937-4276171693-0', '5735376937', '4276171693', '174609559', 'Đường Lê Cơ', 'tertiary', 31.726329601847524, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Forward direction - corridor path', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('5735541514-2242412982-0', '5735541514', '2242412982', '717596068', 'Đường Lê Đức Anh', 'trunk', 11.24508614687002, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'TO_ROUNDABOUT_INBOUND', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('5758104218-6739011589-0', '5758104218', '6739011589', '719435436', 'Đường Lê Đức Anh', 'trunk', 33.46339855773244, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'TO_ROUNDABOUT_INBOUND', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('5797451811-5797451824-0', '5797451811', '5797451824', '169081609', 'Đường số 17A', 'residential', 56.48842036023677, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Frontage segment candidate', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('5797451811-6727444993-0', '5797451811', '6727444993', '169081609', 'Đường số 17A', 'residential', 41.60121165782104, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Frontage segment candidate', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('5797451824-5797451811-0', '5797451824', '5797451811', '169081609', 'Đường số 17A', 'residential', 56.48842036023677, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Frontage segment candidate', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('5797544675-11978436047-0', '5797544675', '11978436047', '169081609', 'Đường số 17A', 'residential', 4.704174314628733, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Frontage segment candidate', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('5797544675-6727444993-0', '5797544675', '6727444993', '169081609', 'Đường số 17A', 'residential', 6.229626209234295, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Frontage segment candidate', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('6712678086-12782098599-0', '6712678086', '12782098599', '138346649', 'Võ Văn Kiệt', 'trunk', 15.82, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Main corridor', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('6716241090-1852696989-0', '6716241090', '1852696989', '174609559', 'Đường Lê Cơ', 'tertiary', 15.743879809731053, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Reverse direction of two-way Lê Cơ segment', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('6716241090-1852697004-0', '6716241090', '1852697004', '174609559', 'Đường Lê Cơ', 'tertiary', 39.122723185668505, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Forward direction - corridor path', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('6716241091-1852696989-0', '6716241091', '1852696989', '174609559', 'Đường Lê Cơ', 'tertiary', 14.3251481342221, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Forward direction - corridor path', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('6716241091-6724006529-0', '6716241091', '6724006529', '174609559', 'Đường Lê Cơ', 'tertiary', 20.092907915872377, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Reverse direction of two-way Lê Cơ segment', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('6724006529-6716241091-0', '6724006529', '6716241091', '174609559', 'Đường Lê Cơ', 'tertiary', 20.092907915872377, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Forward direction - corridor path', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('6724006529-6724012232-0', '6724006529', '6724012232', '174609559', 'Đường Lê Cơ', 'tertiary', 92.63935878126239, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Reverse direction of two-way Lê Cơ segment', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('6724012232-4276171693-0', '6724012232', '4276171693', '174609559', 'Đường Lê Cơ', 'tertiary', 8.429645851096598, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Reverse direction of two-way Lê Cơ segment', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('6724012232-6724006529-0', '6724012232', '6724006529', '174609559', 'Đường Lê Cơ', 'tertiary', 92.6393587812624, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Forward direction - corridor path', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('6727444993-5797451811-0', '6727444993', '5797451811', '169081609', 'Đường số 17A', 'residential', 41.60121165782104, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Frontage segment candidate', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('6727444993-5797544675-0', '6727444993', '5797544675', '169081609', 'Đường số 17A', 'residential', 6.229626209234295, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Frontage segment candidate', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('6727444994-1802527565-0', '6727444994', '1802527565', '169081609', 'Đường số 17A', 'residential', 8.66364105677204, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Frontage segment candidate', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('6727444994-6732723993-0', '6727444994', '6732723993', '169081609', 'Đường số 17A', 'residential', 131.76389789242646, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Frontage segment candidate', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('6732723993-11045868731-0', '6732723993', '11045868731', '169081609', 'Đường số 17A', 'residential', 4.042713211578792, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Frontage segment candidate', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('6732723993-6727444994-0', '6732723993', '6727444994', '169081609', 'Đường số 17A', 'residential', 131.76389789242646, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Frontage segment candidate', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('6739011589-12591683966-0', '6739011589', '12591683966', '717596068', 'Đường Lê Đức Anh', 'trunk', 6.861849354431684, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'TO_ROUNDABOUT_INBOUND', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('6739057332-2242413001-0', '6739057332', '2242413001', '977793635', 'Đường Lê Đức Anh', 'trunk', 11.83297779317513, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'FROM_ROUNDABOUT_OUTBOUND', FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('6740099614-12782098906-0', '6740099614', '12782098906', '138346649', 'Võ Văn Kiệt', 'trunk', 112.73, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Main corridor', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('6786548527-11710410699-0', '6786548527', '11710410699', '476899239', 'Võ Văn Kiệt', 'primary', 8.899201, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Core intersection candidate', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('6786548531-12776948858-0', '6786548531', '12776948858', '1381049838', 'Hồ Học Lãm', 'secondary', 2.934, TRUE, 'Ra_soat_edge_SC01', NULL, NULL, NULL, FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('6786548535-11775251458-0', '6786548535', '11775251458', '1259586399', 'Võ Văn Kiệt', 'trunk', 60.21, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Main corridor', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('6786548536-11710410708-0', '6786548536', '11710410708', '723276606', 'Võ Văn Kiệt', 'trunk', 8.615, TRUE, 'Ra_soat_edge_SC01', NULL, NULL, NULL, FALSE);
INSERT INTO stg_osm_edge_candidates VALUES ('6786560407-6786560408-0', '6786560407', '6786560408', '723578487', 'Võ Văn Kiệt', 'trunk', 43.84, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Main corridor', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('6786560408-12782098565-0', '6786560408', '12782098565', '138346649', 'Võ Văn Kiệt', 'trunk', 52.62, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Main corridor', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('8359481483-10565756902-0', '8359481483', '10565756902', '1040166726', 'Đường Lê Cơ', 'tertiary', 37.44838795836138, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Forward direction - corridor path', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('8359481483-1852697051-0', '8359481483', '1852697051', '1040166726', 'Đường Lê Cơ', 'tertiary', 25.402198614276365, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Reverse direction of two-way Lê Cơ segment', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('9577384063-4275364012-0', '9577384063', '4275364012', '428437965', 'Đường Lê Cơ', 'tertiary', 6.469043506951021, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Forward direction - corridor path', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('9577384063-5416576527-0', '9577384063', '5416576527', '1040166726', 'Đường Lê Cơ', 'tertiary', 7.0354429627748, FALSE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Reverse direction of two-way Lê Cơ segment', TRUE);
INSERT INTO stg_osm_edge_candidates VALUES ('9577384069-4275357755-0', '9577384069', '4275357755', '428437965', 'Đường Lê Cơ', 'tertiary', 19.375847916996666, TRUE, 'Scenario_Edge_Detail', 'HISTORICAL_ADVISORY', 'YES', 'Forward direction - corridor path', TRUE);

-- A. Summary counts
SELECT 'stg_nodes_sc01' AS dataset, COUNT(*) AS row_count FROM stg_osm_node_sc01
UNION ALL
SELECT 'stg_edges_candidates', COUNT(*) FROM stg_osm_edge_candidates
UNION ALL
SELECT 'stg_edges_in_sc06', COUNT(*) FROM stg_osm_edge_candidates WHERE in_sc06_validated;

-- B. Edge endpoints not covered by the 17-node SC01 coordinate subset.
-- This is expected for the wider scenario edge set; do NOT fabricate node coordinates.
SELECT COUNT(DISTINCT endpoint.node_id) AS distinct_edge_endpoint_nodes_without_coordinates
FROM (
  SELECT from_node AS node_id FROM stg_osm_edge_candidates
  UNION
  SELECT to_node AS node_id FROM stg_osm_edge_candidates
) endpoint
LEFT JOIN stg_osm_node_sc01 n ON n.node_id = endpoint.node_id
WHERE n.node_id IS NULL;

-- C. Directed Edge_ID integrity: generated ID must match from-to-key convention as stored in workbook.
-- This is a format review only; key is encoded as the suffix in Edge_ID.
SELECT COUNT(*) AS malformed_edge_id_count
FROM stg_osm_edge_candidates
WHERE edge_id !~ ('^' || from_node || '-' || to_node || '-[0-9]+$');

-- D. Invalid numeric or self-loop checks
SELECT
  COUNT(*) FILTER (WHERE length_m IS NULL OR length_m <= 0) AS invalid_length_count,
  COUNT(*) FILTER (WHERE from_node = to_node) AS self_loop_count,
  COUNT(*) FILTER (WHERE from_node = '' OR to_node = '') AS missing_endpoint_count
FROM stg_osm_edge_candidates;

-- E. Keep SC02 connectors out of historical advisory set (they remain base-graph candidates).
SELECT edge_id, road_type, role, in_sc06_validated
FROM stg_osm_edge_candidates
WHERE source_sheet = 'SC02_Connector_Review'
ORDER BY edge_id;

-- F. Workbook scope: all 20 OD candidates remain non-routable until gate-to-node matching.
-- This query is intentionally informational; OD catalog is not inserted into graph tables.
SELECT 'OD_Place_Candidates: 20 entries; Routing_enabled=NO in workbook' AS od_catalog_status;

ROLLBACK; -- staging-only run; no persistent database changes
