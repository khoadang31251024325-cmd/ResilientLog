# ResilientLog Backend – Dijkstra + Yen K-shortest paths

Backend FastAPI kết nối PostgreSQL, đọc đồ thị đường có hướng từ `public."OSM_EDGE"`.

## 1. Yêu cầu
- Python 3.10 trở lên
- PostgreSQL đang chạy, database `resilientlog`
- Bảng `public."OSM_EDGE"` đã được import
- Graph version mặc định: `OSM_BinhTan_20261207`

## 2. Cài đặt trên Windows
Mở CMD tại thư mục chứa `requirements.txt`:

```bat
py -m venv .venv
.venv\Scripts\activate
py -m pip install -r requirements.txt
```

Sao chép `.env.example` thành `.env`, điền `DB_PASSWORD`. Không chia sẻ file `.env` hoặc mật khẩu.

## 3. Chạy Backend

```bat
py -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Mở `http://127.0.0.1:8000/docs`.

## 4. API hiện có

### Health
`GET /health`

### Dijkstra – giữ nguyên API cũ
`POST /api/routes/shortest-path`

```json
{
  "origin_node_id": 6727634678,
  "destination_node_id": 4550471205
}
```

### Yen K-shortest paths – API mới
`POST /api/routes/k-shortest-paths`

```json
{
  "origin_node_id": 6727634678,
  "destination_node_id": 4550471205,
  "k": 3
}
```

- `k`: số tuyến yêu cầu, từ 1 đến 5; mặc định 3.
- `routes[0]` là tuyến ngắn nhất; các tuyến tiếp theo là các phương án loopless được xếp theo chiều dài tăng dần.
- API có thể trả về ít hơn `k` tuyến nếu đồ thị có hướng không có đủ phương án.
- Mỗi tuyến trả về `distance_m`, `nodes`, `edges`, `node_count`, `edge_count`.

## 5. Quy tắc đồ thị
- Mỗi dòng `OSM_EDGE` là một cạnh có hướng.
- Không tự tạo cạnh ngược.
- Trọng số là `Length_m`.
- Graph version lấy từ biến môi trường `GRAPH_VERSION`.

## 6. Luồng Session/GPS MVP
- Driver Connected Mode tạo Session, xác nhận cấu hình, lưu tuyến Dijkstra, khóa nguồn GPS và ghi từng `GPS_SAMPLE` vào PostgreSQL.
- Mẫu GPS đầu tiên của SIMULATED được đặt tại node đầu tuyến. Mẫu đầu tiên của DEVICE trong phạm vi 15 m từ đúng node đầu tuyến được map-match theo loại `NODE`; trạng thái VERIFIED vẫn phải đạt ngưỡng confidence của rule đang dùng. Các mẫu tiếp theo map-match vào cạnh tuyến.
- Nếu node/cạnh sắp vào có mapping lịch sử đủ điều kiện, backend lưu `ALERT_LOG` và `REROUTE_TRIGGER`. Mapping lịch sử chỉ là cảnh báo tham khảo, không xác nhận tình trạng ngập hiện tại.
- Tuyến Dijkstra ban đầu được giữ làm baseline. Khi reroute, Yen tìm trên graph OSM từ GPS hiện tại sau khi loại cạnh vừa kích hoạt; hệ thống lấy thêm ứng viên rồi loại các đường trùng quá nhiều với tuyến hiện tại hoặc nhau. Nếu chỉ có các đường gần như giống nhau, Driver không hiển thị chúng như phương án độc lập.
- Tuyến thay thế được xếp theo chiều dài trong nhóm ứng viên đủ khác biệt. Thẻ tuyến vẫn báo riêng các cạnh lịch sử khác còn trên đường đi; chỉ cạnh vừa kích hoạt mới bị loại bắt buộc. Khi tài xế SWITCH, backend cập nhật `Active_Route_ID`; Driver chuyển sang geometry của đúng tuyến đã chọn.
- Đây là MVP: map matching GPS thật còn dùng ngưỡng khoảng cách cấu hình, và tốc độ ETA phụ thuộc dữ liệu cấu hình. Người dùng/phiên đăng nhập chưa được xác thực.

## 7. Áp dụng schema migration
Trước khi chạy phiên có cảnh báo lịch sử, áp dụng migration một lần trên database đang dùng:

```bat
psql -U postgres -d resilientlog -f sql/migrations/20261210_widen_candidate_route_avoidance_status.sql
```

Migration chỉ nới `CANDIDATE_ROUTE.Avoidance_Status` từ `VARCHAR(30)` lên `VARCHAR(40)` để lưu trạng thái hợp lệ dài nhất `STILL_CONTAINS_SELECTED_HISTORICAL_EDGES`. Nó giữ nguyên tên cột, kiểu dữ liệu, CHECK constraint và các bảng khác.

## 8. Quy tắc đồ thị
- Mỗi dòng `OSM_EDGE` là một cạnh có hướng.
- Không tự tạo cạnh ngược.
- Trọng số là `Length_m`.
- Graph version lấy từ biến môi trường `GRAPH_VERSION`.

## API đọc Session cho Admin (bổ sung)
- `GET /api/admin/sessions`: đọc danh sách `DELIVERY_SESSION` thật từ PostgreSQL, kèm số lượng `GPS_SAMPLE`.
- `GET /api/system/session-readiness`: kiểm tra số dòng dữ liệu tham chiếu cần thiết để tạo Session. Endpoint chỉ đọc, không thêm/sửa/xóa dữ liệu.
- Hai endpoint Dijkstra/Yen hiện có được giữ nguyên.

Cấu hình `.env` theo `.env.example` trước khi chạy. Không đưa mật khẩu thật vào ZIP hoặc mã nguồn.
