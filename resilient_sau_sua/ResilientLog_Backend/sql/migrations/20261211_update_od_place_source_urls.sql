BEGIN;

ALTER TABLE public."OD_PLACE_CANDIDATE"
    ADD COLUMN IF NOT EXISTS "Secondary_Source_URL" text;

UPDATE public."OD_PLACE_CANDIDATE"
SET "Source_URL"='https://tools.vietmap.vn/live/ban-do-3d/ho-chi-minh/aeon-mall-binh-tan',
    "Secondary_Source_URL"='https://aeonmall-binhtan.com.vn/tin-tuc/bai-gui-xe-aeon-mall-binh-tan'
WHERE "Place_ID"='OD-022';

UPDATE public."OD_PLACE_CANDIDATE"
SET "Secondary_Source_URL"='https://co-opmart.com.vn/he-thong-sieu-thi/co-opmart-binh-tan'
WHERE "Place_ID"='OD-023';

COMMIT;
