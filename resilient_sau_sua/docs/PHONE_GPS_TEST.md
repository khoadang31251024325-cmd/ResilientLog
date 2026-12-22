# Thử GPS thật trên điện thoại

Hướng dẫn này giữ API ở máy tính và chỉ đưa giao diện Driver lên một địa chỉ HTTPS riêng tư. Next.js chuyển tiếp `/api/...` tới FastAPI cùng máy, vì vậy trình duyệt điện thoại không gọi `localhost:8000` và không cần mở cổng Backend ra mạng.

## 1. Chuẩn bị máy tính

1. Đóng hoặc xử lý Session cũ `PAUSED` trong Driver trước khi tạo Session mới.
   API hiện cũng trả danh sách loại xe và nhóm hàng rỗng. Nếu hai mục này không bắt buộc, để trống khi thử GPS; không nhập giá trị ngoài danh sách Backend cung cấp.
2. Khởi động PostgreSQL/PostGIS như khi chạy demo.
3. Trong terminal VS Code thứ nhất:

   ```powershell
   cd D:\ResilientLog\resilient_sau_sua\ResilientLog_Backend
   py -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
   ```

4. Mở `http://127.0.0.1:8000/health` trên máy tính; cần thấy `status: ok`.
5. Trong terminal VS Code thứ hai:

   ```powershell
   cd D:\ResilientLog\resilient_sau_sua\resilientlog-frontend
   npm run dev -- --hostname 127.0.0.1
   ```

6. Mở `http://127.0.0.1:3000/driver` trên máy tính để chắc chắn Driver vẫn hoạt động.

Next.js chuyển API qua `http://127.0.0.1:8000`; `.env.local` cũng cho phép đúng hostname Serve đang dùng truy cập dev server. Nếu hostname Tailscale đổi, cập nhật `RESILIENTLOG_ALLOWED_DEV_ORIGINS` bằng hostname mới (chỉ tên máy, không thêm `https://`), rồi khởi động lại Next.js. Để trống `NEXT_PUBLIC_RESILIENTLOG_API_URL` khi dùng điện thoại.

## 2. Cấp HTTPS riêng tư cho điện thoại

Một cách thử không mở Backend ra Internet là dùng Tailscale Serve:

1. Cài Tailscale trên máy tính và điện thoại, đăng nhập cùng một mạng Tailscale cá nhân.
2. Trên máy tính, mở PowerShell và chạy:

   ```powershell
   tailscale serve --bg 3000
   ```

3. Nếu Tailscale yêu cầu bật HTTPS cho mạng cá nhân, làm theo trang xác nhận mà nó mở.
4. Lệnh sẽ in ra địa chỉ HTTPS `*.ts.net`. Chỉ mở địa chỉ này khi điện thoại đã kết nối Tailscale. Dùng `serve`, không bật `funnel`.

Tài liệu chính thức: [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve) và [lệnh Serve](https://tailscale.com/docs/reference/tailscale-cli/serve). Serve chỉ cấp địa chỉ trong mạng Tailscale; không gửi địa chỉ đó cho người không được phép vào mạng.

## 3. Kiểm tra GPS trước khi chạy

1. Trên điện thoại, mở địa chỉ HTTPS vừa nhận bằng Chrome hoặc Safari.
2. Cho phép quyền vị trí chính xác cho trang web; bật Location/GPS trên điện thoại.
3. Tạo chuyến mới ở **Connected Mode**, chọn nguồn GPS **Thiết bị/GPS thật** (không chọn mô phỏng).
4. Đứng yên ngoài trời đến khi app nhận được vị trí. Nếu app không nhận được, kiểm tra quyền vị trí, kết nối Tailscale và hai terminal còn chạy.
5. Mở Admin trên máy tính, chọn Session mới. Xác nhận GPS sample tăng, nguồn là `DEVICE`, và map matching có trạng thái hợp lệ. Nếu vẫn là `SIMULATED` hoặc không có sample thì chưa chạy ra đường.
6. Khi kiểm tra tại chỗ thành công, mới chạy một chuyến ngắn. Người lái không thao tác điện thoại khi xe đang di chuyển; nên có người đi cùng quan sát màn hình.
7. Kết thúc chuyến và xác nhận Session, GPS samples, cảnh báo và quyết định tuyến được lưu ở Admin/SQL.

GPS trên trình duyệt cần secure context như HTTPS: [MDN Geolocation API](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation_API). Cảnh báo của app dựa trên vị trí từng ghi nhận trong dữ liệu lịch sử, không phải xác nhận đường đang ngập.

## Dừng chia sẻ

Khi xong thử nghiệm, chạy:

```powershell
tailscale serve off
```

Giữ Backend ở `127.0.0.1:8000`; không mở trực tiếp cổng `8000` ra mạng hoặc Internet.
