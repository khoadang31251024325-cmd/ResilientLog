-- Restore the Driver MVP reference choices used by the interface.
-- One supported delivery vehicle (motorbike); cargo profile remains optional.
INSERT INTO public."VEHICLE_TYPE"
    ("Vehicle_Type_Code", "Vehicle_Type_Name", "Description", "Is_Active")
VALUES
    ('MOTORBIKE', 'Xe máy', 'Phương tiện giao hàng được hỗ trợ trong MVP.', TRUE)
ON CONFLICT ("Vehicle_Type_Code") DO UPDATE
SET "Vehicle_Type_Name" = EXCLUDED."Vehicle_Type_Name",
    "Description" = EXCLUDED."Description",
    "Is_Active" = TRUE;

INSERT INTO public."CARGO_GROUP"
    ("Cargo_Group_Code", "Cargo_Group_Name", "Description", "Is_Active")
VALUES
    ('STANDARD', 'Hàng thông thường', 'Nhóm hàng tùy chọn cho phiên giao hàng.', TRUE),
    ('FOOD', 'Thực phẩm', 'Nhóm hàng tùy chọn cho phiên giao hàng.', TRUE)
ON CONFLICT ("Cargo_Group_Code") DO UPDATE
SET "Cargo_Group_Name" = EXCLUDED."Cargo_Group_Name",
    "Description" = EXCLUDED."Description",
    "Is_Active" = TRUE;
