from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_BREAK
from docx.oxml import OxmlElement
from pathlib import Path

OUT=Path(__file__).parent/'deliverables'
def tbl(d,heads,rows):
 t=d.add_table(rows=1,cols=len(heads)); t.style='Light Shading Accent 1'
 for c,x in zip(t.rows[0].cells,heads): c.text=x
 for row in rows:
  cells=t.add_row().cells
  for c,x in zip(cells,row): c.text=x
report=OUT/'02_Bao_cao_gioi_thieu_5_trang.docx'
d=Document(report)
# Remove rigid page breaks that stranded a final paragraph at the top of a new page.
for p in list(d.paragraphs):
    for br in p._p.xpath('.//w:br[@w:type="page"]'):
        br.getparent().remove(br)
    if not p.text.strip() and not p._p.xpath('.//w:br'):
        # Keep paragraphs that carry explicit section properties.
        if not p._p.xpath('./w:pPr/w:sectPr'): p._element.getparent().remove(p._element)
s=d.sections[0]; s.top_margin=Inches(.62); s.bottom_margin=Inches(.62); s.left_margin=Inches(.72); s.right_margin=Inches(.72)
normal=d.styles['Normal']; normal.font.size=Pt(10.4); normal.paragraph_format.line_spacing=1.08; normal.paragraph_format.space_after=Pt(5)
for sty,size in [('Heading 1',15),('Heading 2',11.5)]:
 d.styles[sty].font.size=Pt(size)
 d.styles['Heading 1'].paragraph_format.keep_with_next=True
 d.styles['Heading 2'].paragraph_format.keep_with_next=True
d.save(report)

guide=OUT/'03_Cam_nang_day_du_ResilientLog.docx'; d=Document(guide)
d.add_page_break(); d.add_heading('LUỒNG VẬN HÀNH CHI TIẾT — TỪ MỞ ỨNG DỤNG ĐẾN ĐỐI CHIẾU DATABASE',level=1)
d.add_paragraph('Phần này mô tả thứ tự thực thi và cách xác nhận mỗi chặng. Một bước được coi là hoàn tất khi có kết quả quan sát được ở giao diện hoặc phản hồi Backend; thao tác nhấn nút chưa tự chứng minh bản ghi đã commit.')
flows=[
('Luồng 0 — Chuẩn bị môi trường','Mục tiêu: các lớp ứng dụng cùng trỏ tới một database/graph.','Đầu vào: thư mục dự án, PostgreSQL, cấu hình .env/.env.local.','Thao tác: khởi động PostgreSQL; chạy Uvicorn trong thư mục backend; GET /health; chạy Next từ đúng frontend; mở /driver và /admin. Trên điện thoại bật Tailscale và vào URL Serve HTTPS.','Kết quả mong đợi: health status ok; frontend trả trang; API proxy đọc được options/OD; desktop và phone ở cùng tailnet.','Nếu sai: phân loại lỗi DB, backend port, Next proxy, hostname dev allowlist, Serve/Tailscale hay browser permission. Sửa đúng lớp, không đổi nhiều cấu hình cùng lúc.'),
('Luồng 1 — Chọn chế độ và tạo chuyến mới','Mục tiêu: xác định đây là minh họa UI hay một chuyến Connected có backend.','Đầu vào: trạng thái app và lựa chọn chế độ trong Settings.','Thao tác: chọn Preview để tập UI; chọn Connected để dùng backend. Về Tổng quan, bấm Tạo chuyến mới. Nếu còn Session RUNNING/PAUSED, xử lý phiên đó trước.','Kết quả mong đợi: draft chuyến mới có ID duy nhất; mode được giữ đúng.','Điểm kiểm tra: badge Preview/Connected. Nếu demo persistence, phải Connected hoặc biết rõ Preview cũng gọi API lưu Session nhưng route preview vẫn local/minh họa.'),
('Luồng 2 — Lấy điểm xuất phát bằng GPS thiết bị','Mục tiêu: chỉ nhận origin nếu điểm thiết bị nằm trong coverage có graph.','Đầu vào: permission Location chính xác; GPS bật; HTTPS; đứng yên để fix ổn định.','Thao tác: chọn nhận vị trí thiết bị; trình duyệt xin quyền; frontend nhận latitude/longitude/accuracy; gửi request resolve-origin; backend tìm node routable và tính snap distance/ambiguity.','Thành công: backend trả verified/unique theo contract; giao diện hiển thị preview điểm và cho xác nhận; sau khi xác nhận chuyển chọn destination.','Nhánh thất bại: permission denied → bật quyền; tọa độ null/stale → chờ fix mới; outside coverage/far → di chuyển vào khu có graph hoặc chọn điểm tên; ambiguous → chọn lại thủ công. Không dùng tọa độ sai để ép session.'),
('Luồng 3 — Chọn origin/destination theo tên hoặc map','Mục tiêu: có hai node hợp lệ cùng graph version.','Đầu vào: OD candidates do API cung cấp hoặc điểm nhập manual được backend resolve.','Thao tác: chọn điểm đi; chọn điểm đến; backend ghi nhận endpoint label/input coordinate/matched node/snap/method/source trong quá trình tạo Session.','Thành công: Origin_Node_ID và Destination_Node_ID tồn tại và có đường có hướng; route API có thể tìm path.','Nhánh thất bại: cặp không liên thông theo chiều → thử cặp khác; point catalog không cùng graph → kiểm tra graphVersion; snap quá xa/ambiguity → không xác nhận.'),
('Luồng 4 — Thông tin chuyến và xác nhận','Mục tiêu: tạo một Session persistence có các FK hợp lệ.','Đầu vào: OD, Scenario/context, phương tiện và nhóm hàng tùy chọn.','Thao tác: chọn MOTORBIKE/Xe máy nếu trường bắt buộc; cargo STANDARD hoặc FOOD có thể để trống; bấm xác nhận chuyến. Frontend gửi ensureSession; backend kiểm tra ID/payload/FK/endpoint; sau đó frontend gọi resolveConfig để khóa version và tạo snapshot.','Thành công: Session_ID mới hiển thị; Session chuyển từ NEW/PENDING qua READY/CONFIRMED; parameter snapshot gắn với phiên.','Nhánh thất bại: unknown FK → tải lại options, không đoán mã; HTTP 409 → ID đã gắn payload khác; graph/config/dataset gate fail → xem lỗi cấu hình/graph, không sửa DB bằng cách bypass constraint.'),
('Luồng 5 — Tính và đọc baseline','Mục tiêu: vẽ đúng tuyến cơ sở do backend trả.','Đầu vào: Session READY, OD nodes và fixed graph.','Thao tác: gọi /routes/baseline; backend Dijkstra trên directed OSM_EDGE, trọng số Length_m; persist ROUTE/ROUTE_EDGE và trả geometry.','Thành công: found=true, endpoint đúng, route ID và geometry có thứ tự; bản đồ Connected dùng tile OSM thật.','Nhánh thất bại: no route → kiểm tra direction/connectivity/version/status; geometry thiếu → không vẽ đường tượng trưng rồi gọi là thật; chỉ Preview mới dùng MapArt minh họa.'),
('Luồng 6 — Bắt đầu tracking','Mục tiêu: khóa source và bắt đầu chu trình ghi GPS.','Đầu vào: Session READY, baseline route active, quyền GPS nếu DEVICE.','Thao tác: Driver chọn DEVICE hoặc SIMULATED; API start-tracking chuyển Session sang RUNNING và khóa source. SIMULATED chạy theo route geometry trong thời lượng demo; DEVICE nhận cập nhật từ geolocation browser.','Thành công: status RUNNING; GPS_Source_Type khớp lựa chọn; progress tăng theo samples backend.','Nhánh thất bại: không có sample → xem response start-tracking, network, source lock, session state; DEVICE permission/HTTPS; mô phỏng không được gọi là GPS thiết bị.'),
('Luồng 7 — Ghi GPS_SAMPLE và map-match','Mục tiêu: chứng minh từng mẫu được Backend nhận và lưu.','Đầu vào: Session RUNNING, step sequence, timestamp, lat/lon; accuracy nếu có.','Thao tác: gửi /gps-samples; backend validate source/session/version, sequence, time; tìm matched node/edge theo map-match rule; ghi GPS_SAMPLE và trả status/IDs.','Thành công: count tăng trong Admin/API/SQL; Step_No tăng; timestamp liên tục; matched edge/node và status hợp lý. DEVICE sample có thể UNVERIFIED; status phải được giữ đúng.','Nhánh lỗi: request không đến → proxy/network; FK/session status mismatch → session lifecycle; GPS nhảy/stale → chờ/chọn GPS ổn; không tự insert hàng loạt để giả lập thành công.'),
('Luồng 8 — Đánh giá historical exposure','Mục tiêu: so route/sample với eligible historical candidates.','Đầu vào: baseline/active route geometry và mapping thuộc active dataset đủ điều kiện.','Thao tác: gọi historical exposure/evaluation; backend tìm cạnh candidate giao route/sample, tạo ALERT_LOG/REROUTE_TRIGGER nếu đủ điều kiện.','Kết quả A: exposure 0 → thông báo không đi qua đoạn lịch sử đủ điều kiện, không cần quyết định KEEP/SWITCH. Kết quả B: có exposure → cảnh báo advisory, hiện trạng chưa xác minh.','Nhánh chưa verified: mapping/sample chưa đủ rule → không khẳng định đã cảnh báo chắc chắn; mở log xem lý do. Không sửa mapping status để cố tạo cảnh báo.'),
('Luồng 9 — Yen tạo phương án và Driver quyết định','Mục tiêu: chỉ cho chọn tuyến thay thế thật sự khác và hợp lệ.','Đầu vào: trigger edge, current matched position/node, destination và directed graph.','Thao tác: backend gọi Yen, loại cạnh kích hoạt theo scenario request; lọc loop, đường không đến cùng đích và near-duplicate bằng diversity thresholds; trả option metrics/exposure.','Thành công: mỗi option có route ID, geometry, distance, exposure; nút SWITCH nằm trong thẻ; KEEP tiếp tục tuyến hiện hành.','Khi SWITCH: gửi route decision; chờ backend accepted + commit; đọc Active_Route_ID; frontend thay map geometry. Khi rejected: giữ active cũ và báo lỗi. Nếu không option: giải thích topology/bộ lọc, không hiện tuyến baseline dưới nhãn alternative.'),
('Luồng 10 — Hoàn tất và kiểm tra Admin','Mục tiêu: đóng chuyến và đối chiếu persistence đầu-cuối.','Đầu vào: Session_ID được ghi lại khi bắt đầu.','Thao tác: hoàn tất Session theo UI; mở /admin, tìm đúng ID, đối chiếu status, OD, source, sample count, route IDs, alert, decisions và versions.','SQL read-only theo Session_ID kiểm tra DELIVERY_SESSION, GPS_SAMPLE ORDER BY Step_No, ROUTE/ROUTE_EDGE và ROUTE_DECISION_LOG.','Pass: Session và child rows khớp nhau; trạng thái kết thúc; active route đúng; mọi cảnh báo/decision có audit. Nếu lệch, ghi timestamp, ID và payload response, không xóa dữ liệu.'),
]
for h,goal,inp,act,ok,fail in flows:
 d.add_heading(h,level=2); d.add_paragraph(goal); d.add_paragraph(inp); d.add_paragraph(act); d.add_paragraph(ok); d.add_paragraph(fail)
d.add_heading('Sơ đồ chuỗi gọi rút gọn',level=2)
d.add_paragraph('Driver → GET reference/OD → resolve origin/coordinate → POST create Session → resolve-config → baseline Dijkstra → start-tracking → POST GPS_SAMPLE lặp theo Step_No → historical evaluation → reroute-options nếu trigger → route-decisions KEEP/SWITCH → complete/transition → Admin GET list/detail → SQL read-only audit.')
d.add_heading('Các trạng thái lỗi thường bị nhầm',level=2)
tbl(d,['Quan sát','Nghĩa chính xác','Bước tiếp'],[['Session có trong Admin, GPS count = 0','Session đã persist nhưng tracking/sample chưa ghi.','Mở tracking response/source; kiểm tra gọi GPS endpoint.'],['GPS_SAMPLE có, matched edge null','Có nhận tọa độ nhưng không map-match edge thành công/đủ rule.','Xem status, accuracy, distance, graph/rule version.'],['Không có alert','Có thể route không cắt candidate hoặc mapping không eligible.','Đọc historical evaluation trước khi gọi bug.'],['Có warning nhưng không có option','Trigger tồn tại nhưng Yen/diversity không còn phương án hợp lệ.','Tiếp tục route có kiểm soát hoặc đổi OD.'],['SWITCH click nhưng map không đổi','Có thể frontend chỉ đổi local state hoặc backend reject.','Đối chiếu decision status và Active_Route_ID.'],['Map trống nhưng API có geometry','Tile/projection/render issue, không nhất thiết route calculation fail.','Tách kiểm tra geometry layer khỏi basemap tiles.']])
d.save(guide)
print('Reflowed report and expanded runbook.')
