BEGIN;

CREATE TABLE IF NOT EXISTS public."OD_PLACE_CANDIDATE" (
    "Place_ID" character varying(30) PRIMARY KEY,
    "Catalog_Version" character varying(20) NOT NULL,
    "Place_Name" character varying(160) NOT NULL,
    "Access_Name" character varying(160) NOT NULL,
    "Latitude" double precision NOT NULL,
    "Longitude" double precision NOT NULL,
    "Graph_Version" character varying(30) NOT NULL,
    "Matched_Node_ID" bigint NOT NULL,
    "Snap_Distance_m" numeric(8,2) NOT NULL CHECK ("Snap_Distance_m" >= 0),
    "Access_Mode" character varying(20) NOT NULL DEFAULT 'ALL',
    "Source_URL" text NOT NULL,
    "Secondary_Source_URL" text,
    "Map_Review_Status" character varying(30) NOT NULL DEFAULT 'MAP_SOURCE_REVIEWED',
    "Field_Verification_Status" character varying(20) NOT NULL DEFAULT 'OPEN',
    "Routing_Enabled" boolean NOT NULL DEFAULT false,
    "Review_Note" text,
    "Created_At" timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FK_OD_PLACE_CANDIDATE_NODE"
        FOREIGN KEY ("Graph_Version", "Matched_Node_ID")
        REFERENCES public."OSM_NODE" ("Graph_Version", "Node_ID")
);

CREATE TABLE IF NOT EXISTS public."SESSION_ENDPOINT_RESOLUTION" (
    "Session_ID" character varying(20) NOT NULL,
    "Endpoint_Role" character varying(12) NOT NULL
        CHECK ("Endpoint_Role" IN ('ORIGIN', 'DESTINATION')),
    "Endpoint_Label" character varying(160) NOT NULL,
    "Input_Latitude" double precision,
    "Input_Longitude" double precision,
    "Matched_Node_ID" bigint NOT NULL,
    "Snap_Distance_m" numeric(8,2) CHECK ("Snap_Distance_m" >= 0),
    "Resolution_Method" character varying(20) NOT NULL
        CHECK ("Resolution_Method" IN ('NAMED_GATE', 'MAP_COORDINATE', 'DEVICE_GPS', 'CATALOG_NODE')),
    "Source_URL" text,
    "Graph_Version" character varying(30) NOT NULL,
    "Dataset_Version" character varying(30) NOT NULL,
    "Resolved_At" timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY ("Session_ID", "Endpoint_Role"),
    CONSTRAINT "FK_SESSION_ENDPOINT_RESOLUTION_SESSION"
        FOREIGN KEY ("Session_ID")
        REFERENCES public."DELIVERY_SESSION" ("Session_ID") ON DELETE CASCADE,
    CONSTRAINT "FK_SESSION_ENDPOINT_RESOLUTION_NODE"
        FOREIGN KEY ("Graph_Version", "Matched_Node_ID")
        REFERENCES public."OSM_NODE" ("Graph_Version", "Node_ID"),
    CONSTRAINT "CK_SESSION_ENDPOINT_COORDINATE_PAIR"
        CHECK (("Input_Latitude" IS NULL) = ("Input_Longitude" IS NULL))
);

CREATE INDEX IF NOT EXISTS "IX_OD_PLACE_CANDIDATE_ROUTABLE"
    ON public."OD_PLACE_CANDIDATE" ("Routing_Enabled", "Place_Name");

INSERT INTO public."OD_PLACE_CANDIDATE" (
    "Place_ID", "Catalog_Version", "Place_Name", "Access_Name",
    "Latitude", "Longitude", "Graph_Version", "Matched_Node_ID",
    "Snap_Distance_m", "Access_Mode", "Source_URL", "Secondary_Source_URL", "Map_Review_Status",
    "Field_Verification_Status", "Routing_Enabled", "Review_Note"
) VALUES
    (
        'OD-021', 'OD_CATALOG_V1', 'Bến xe Miền Tây', 'Cổng 2, đường Kinh Dương Vương',
        10.740788, 106.618646, 'OSM_BinhTan_20261207', 5797843759,
        35.66, 'ALL',
        'https://tools.vietmap.vn/live/ban-do-3d/ho-chi-minh/ben-xe-mien-tay', NULL,
        'MAP_SOURCE_REVIEWED', 'OPEN', true,
        'Cổng lấy theo bản đồ Vietmap; node gần nhất trong OSM graph có 3 cạnh đi ra. Điểm tuyến là node OSM, không phải đường dẫn nội bộ bến xe.'
    ),
    (
        'OD-022', 'OD_CATALOG_V1', 'AEON Mall Bình Tân', 'Cổng xe đường D5 (Gate 7)',
        10.741821, 106.610366, 'OSM_BinhTan_20261207', 10871492930,
        14.43, 'CAR',
        'https://tools.vietmap.vn/live/ban-do-3d/ho-chi-minh/aeon-mall-binh-tan',
        'https://aeonmall-binhtan.com.vn/tin-tuc/bai-gui-xe-aeon-mall-binh-tan',
        'MAP_SOURCE_REVIEWED', 'OPEN', true,
        'Cổng D5 xác nhận là cổng xe theo hướng dẫn AEON; node OSM gần nhất khớp đường D5. Không gán cổng này cho xe máy.'
    ),
    (
        'OD-023', 'OD_CATALOG_V1', 'Co.opmart Bình Tân', 'Điểm đón/trả khách đường 19',
        10.753289, 106.613467, 'OSM_BinhTan_20261207', 366391313,
        43.03, 'ALL',
        'https://tools.vietmap.vn/live/ban-do-3d/ho-chi-minh/co-opmart-binh-tan',
        'https://co-opmart.com.vn/he-thong-sieu-thi/co-opmart-binh-tan',
        'MAP_SOURCE_REVIEWED', 'OPEN', true,
        'Điểm đón khách có trên bản đồ Vietmap; graph node khớp với đường 19. Khoảng nối 43.03 m là xấp xỉ, chưa khảo sát lối vào thực địa.'
    )
ON CONFLICT ("Place_ID") DO NOTHING;

COMMIT;
