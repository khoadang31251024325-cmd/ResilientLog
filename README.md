# ResilientLog

**ResilientLog** là MVP hỗ trợ tài xế chọn lộ trình, theo dõi chuyến đi và nhận nhắc nhở khi tuyến chạm các vị trí từng được ghi nhận ngập. Cảnh báo phản ánh dữ liệu lịch sử, không xác nhận tình trạng ngập tại thời điểm chạy.

## Chức năng chính

- **Driver:** chọn điểm đi và điểm đến, xem tuyến cơ sở và các tuyến ứng viên, theo dõi GPS mô phỏng hoặc GPS thiết bị, xem cảnh báo lịch sử và giữ/chuyển tuyến.
- **Admin:** xem Session đã lưu, trạng thái chuyến, tuyến đang chọn, mẫu GPS và nhật ký quyết định để phục vụ giám sát, kiểm tra và demo.
- **Hai chế độ:** Preview hỗ trợ trình bày luồng; Connected Mode kết nối API và PostgreSQL để lưu dữ liệu chuyến thực.

## Công nghệ và cách tính tuyến

- **Next.js và React:** giao diện web Driver và Admin.
- **FastAPI:** API, kiểm tra dữ liệu đầu vào, xử lý Session/GPS và nghiệp vụ tuyến.
- **PostgreSQL và PostGIS:** lưu dữ liệu quan hệ cùng vị trí và hình học không gian.
- **OpenStreetMap:** nguồn nền cho mạng đường. Dữ liệu đường trong phạm vi dự án được đưa vào graph có hướng.
- **Dijkstra:** tìm tuyến cơ sở có tổng chiều dài thấp nhất trên graph.
- **Yen:** tạo các tuyến ngắn nhất ứng viên; hệ thống lọc tuyến trùng lặp trước khi trình bày lựa chọn.

## Cấu trúc repo

| Thư mục hoặc tệp | Nội dung |
| --- | --- |
| [`resilient_sau_sua/ResilientLog_Backend`](resilient_sau_sua/ResilientLog_Backend/) | Backend FastAPI hiện hành, SQL migration và cấu hình mẫu |
| [`resilient_sau_sua/resilientlog-frontend`](resilient_sau_sua/resilientlog-frontend/) | Ứng dụng Next.js hiện hành, gồm Driver và Admin |
| [`resilient_sau_sua/docs`](resilient_sau_sua/docs/) | Hướng dẫn chạy, kiểm thử GPS và tài liệu nghiệp vụ hiện hành |
| [`resilient_sau_sua/docs/deliverables`](resilient_sau_sua/docs/deliverables/) | Kịch bản slide, báo cáo ngắn và cẩm nang hệ thống |
| [`File hoàn thiện các tuần/FR_NFR.xlsx`](File%20ho%C3%A0n%20thi%E1%BB%87n%20c%C3%A1c%20tu%E1%BA%A7n/FR_NFR.xlsx) | Danh sách yêu cầu chức năng và phi chức năng |
| [`File hoàn thiện các tuần/ResilientLog_Dataset_chinh.xlsx`](File%20ho%C3%A0n%20thi%E1%BB%87n%20c%C3%A1c%20tu%E1%BA%A7n/ResilientLog_Dataset_chinh.xlsx) | Dataset chính của dự án |
| [`File hoàn thiện các tuần`](File%20ho%C3%A0n%20thi%E1%BB%87n%20c%C3%A1c%20tu%E1%BA%A7n/) | Mô hình dữ liệu, sơ đồ phân tích thiết kế và tài liệu theo tuần |

Thư mục `resilient_sau_sua` là bản code hiện hành để chạy demo. Một số thư mục khác giữ lại tài liệu hoặc bản làm việc cũ để đối chiếu; không dùng chúng làm lệnh khởi động ứng dụng hiện hành.

## Chạy local trên Windows

### 1. Chuẩn bị database

Khởi động PostgreSQL/PostGIS và database `resilientlog` đã được nạp schema, graph, dataset và dữ liệu tham chiếu cần thiết. Không có database phù hợp thì Connected Mode không thể lưu Session hoặc tính tuyến.

### 2. Chạy backend

Mở PowerShell tại thư mục backend:

```powershell
cd D:\ResilientLog\resilient_sau_sua\ResilientLog_Backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
py -m pip install -r requirements.txt
Copy-Item .env.example .env  # chỉ chạy lần đầu
```

Điền thông tin kết nối database vào `.env`, sau đó chạy:

```powershell
py -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Kiểm tra `http://127.0.0.1:8000/health` và tài liệu API tại `http://127.0.0.1:8000/docs`.

### 3. Chạy frontend

Mở PowerShell thứ hai:

```powershell
cd D:\ResilientLog\resilient_sau_sua\resilientlog-frontend
npm.cmd ci
Copy-Item .env.local.example .env.local  # chỉ chạy lần đầu
npm.cmd run dev -- --hostname 127.0.0.1
```

Mở Driver tại `http://127.0.0.1:3000/driver` và Admin tại `http://127.0.0.1:3000/admin`. Với thử nghiệm GPS trên điện thoại trong tailnet, làm theo [`PHONE_GPS_TEST.md`](resilient_sau_sua/docs/PHONE_GPS_TEST.md). `.env` và `.env.local` là cấu hình riêng của máy, không đưa lên GitHub.

## Tài liệu tham khảo trong repo

- [Danh mục điểm đi/đến, quy tắc tránh ngập lịch sử và yêu cầu bổ sung](resilient_sau_sua/docs/OD_MVP_CATALOG_AND_REQUIREMENTS.md)
- [Hướng dẫn GPS thiết bị](resilient_sau_sua/docs/PHONE_GPS_TEST.md)
- [Kịch bản thuyết trình](resilient_sau_sua/docs/deliverables/01_Kich_ban_slide_thuyet_trinh.docx)
- [Báo cáo giới thiệu 5 trang](resilient_sau_sua/docs/deliverables/02_Bao_cao_gioi_thieu_5_trang.docx)
- [Cẩm nang đầy đủ ResilientLog](resilient_sau_sua/docs/deliverables/03_Cam_nang_day_du_ResilientLog.docx)

## Bảo mật và dữ liệu

Không commit thông tin đăng nhập database, khóa truy cập, cấu hình Tailnet cá nhân hay dữ liệu thử nghiệm nhạy cảm. Lịch sử ngập trong ứng dụng là dữ liệu tham khảo; cần diễn đạt đúng là “đã từng ghi nhận ngập”, không phải dự báo hay xác nhận ngập trực tiếp.
