# ResilientLog Backend – bản khởi tạo

Backend FastAPI tối thiểu để kiểm tra kết nối PostgreSQL và chạy Dijkstra trực tiếp trên `public."OSM_EDGE"`.

## 1. Yêu cầu
- Python 3.10 trở lên
- PostgreSQL đang chạy, database `resilientlog`
- Bảng `public."OSM_EDGE"` đã được import
- Graph version mặc định: `OSM_BinhTan_20261207`

## 2. Cài đặt trên Windows

Mở CMD tại thư mục chứa `requirements.txt`, chạy:

```bat
py -m venv .venv
.venv\Scripts\activate
py -m pip install -r requirements.txt
```

File `.env.example` được cung cấp. Sao chép thành `.env`, sau đó điền mật khẩu PostgreSQL vào `DB_PASSWORD`. Không gửi file `.env` hoặc mật khẩu cho người khác.

## 3. Chạy Backend

```bat
py -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Mở:
- http://127.0.0.1:8000/health
- http://127.0.0.1:8000/docs

## 4. Thử API Dijkstra

Trong `/docs`, mở `POST /api/routes/shortest-path`, chọn Try it out, nhập:

```json
{
  "origin_node_id": 5797843855,
  "destination_node_id": 4550471205
}
```

Nhấn Execute. Kết quả mong đợi có `found: true`, `loaded_edge_count: 34443`, `nodes`, `edges`, `distance_m`.

Ba cặp còn lại:
- 4550471205 → 5797843855
- 6727634678 → 4550471205
- 4550471205 → 6727634678

## 5. Quy tắc đồ thị
- Mỗi dòng `OSM_EDGE` là một cạnh có hướng.
- Không tự tạo cạnh ngược.
- Trọng số là `Length_m`.
- Graph version lấy từ biến môi trường `GRAPH_VERSION`.

## 6. Giới hạn
Đây là skeleton API để kiểm tra DB và Dijkstra, chưa phải toàn bộ Backend ResilientLog. Chưa triển khai Session, GPS, map matching, KEEP/SWITCH, Yen, D* Lite, xác thực hoặc lưu route. Đang tải toàn bộ cạnh từ DB cho mỗi request để đơn giản hóa kiểm thử; cần tối ưu cache trước khi triển khai thật.
