from docx import Document
from pathlib import Path
p=Path(__file__).parent/'deliverables'/'01_Kich_ban_thuyet_trinh_5_phut_BAN_CAP_NHAT.docx'
source=Path(__file__).parent/'deliverables'/'01_Kich_ban_thuyet_trinh_5_phut.docx'
d=Document(source)
by_start={
'Chữ đặt trên slide:\nRESILIENTLOG':'RESILIENTLOG\nHỗ trợ tài xế cân nhắc tuyến qua vị trí từng ghi nhận ngập\nPhạm vi MVP: Bình Tân • cảnh báo lịch sử, không xác nhận hiện trạng',
'Chữ đặt trên slide:\nDRIVER:':'DRIVER: tạo chuyến → chọn điểm → theo dõi → KEEP/SWITCH\nADMIN: xem Session → GPS → cảnh báo → quyết định\nBackend lưu cùng Session_ID để tra cứu lại',
'Chữ đặt trên slide:\n1. Chọn điểm xuất phát':'CHỌN ĐIỂM → XEM TUYẾN → THEO DÕI GPS → CHỌN GIỮ/ĐỔI\nGPS mô phỏng: phát lại tuyến • GPS thiết bị: vị trí thực',
'Chữ đặt trên slide:\nDATASET RL_DATASET':'DATASET RL_DATASET_V1_6 • GRAPH OSM_BinhTan_20261207\n17.993 node • 34.443 cạnh có hướng • 81 cạnh lịch sử đủ điều kiện (audit)\nExtent graph: 106,5744–106,6409°E; 10,6969–10,7675°N*\nHành lang: Hồ Học Lãm–Võ Văn Kiệt • Võ Văn Kiệt–An Dương Vương • Lê Cơ • 17A/AEON • QL1/An Lạc\nPOI: Bến xe Miền Tây • AEON Gate D5 (CAR) • Co.opmart đường 19\nDijkstra: min Σ Length_m → đối chiếu cạnh lịch sử → Yen tìm tuyến khác\n*Khung bao graph, không phải ranh giới hành chính hay flood map live.',
'Chữ đặt trên slide:\nĐÃ CÓ:':'ĐÃ CÓ: Connected Session • tuyến graph • GPS • advisory lịch sử • Admin audit\nCẦN ĐO THÊM: độ chính xác GPS/map-match • xác minh lối tiếp cận\nHỗ trợ quyết định, không thay thế đánh giá an toàn.'
}
for p0 in d.paragraphs:
 for prefix,value in by_start.items():
  if p0.text.startswith(prefix): p0.text=value
paras=list(d.paragraphs)
for idx,p0 in enumerate(paras):
 if p0.text.startswith('Hình nên dùng:'):
  title=''
  for prev in reversed(paras[:idx]):
   if prev.style.name=='Heading 1': title=prev.text; break
  if 'Slide 1' in title: p0.text='ẢNH DUY NHẤT: chụp trang Tổng quan Driver khi chạy hệ thống; dùng ảnh thật của app, không thêm ảnh bản đồ ngoài/stock/hình vẽ.'
  elif 'Slide 2' in title: p0.text='ẢNH DUY NHẤT: chụp màn Driver và trang Admin đang mở cùng Session trong lần demo; không dùng sơ đồ vẽ ngoài ứng dụng.'
  elif 'Slide 3' in title: p0.text='ẢNH DUY NHẤT: chụp màn chọn điểm và màn theo dõi Connected trong cùng lần chạy; nếu không có alert thật thì chụp trạng thái không có candidate, không ghép cảnh báo giả.'
  elif 'Slide 4' in title: p0.text='ẢNH DUY NHẤT: chụp bản đồ OSM/tuyến trong Driver Connected, kèm ảnh Admin của đúng Session nếu cần. Tất cả ảnh phải lấy trong lúc chạy app/demo; không dùng ảnh địa lý ngoài hoặc minh họa.'
  elif 'Slide 5' in title: p0.text='ẢNH DUY NHẤT: chụp Admin của Session vừa demo, thấy trạng thái và GPS sample/decision thực tế; nếu chưa có dữ liệu thì dùng ảnh giao diện hiện có và ghi rõ chưa kiểm chứng.'
for p0 in d.paragraphs:
 if p0.text.startswith('Hình:') or p0.text.startswith('Bố cục:'):
  if p0.text.startswith('Hình:'):
   p0.text='Ảnh trên slide chỉ được chụp trực tiếp từ Driver/Admin trong buổi chạy hệ thống và kiểm demo; không dùng ảnh stock, bản đồ tải ngoài, sơ đồ/hình vẽ minh họa hoặc ảnh tạo giả.'
  elif 'extent graph' in p0.text:
   p0.text='Bố cục: ảnh chụp bản đồ trong app chiếm khoảng nửa slide; bên cạnh đặt 5–6 dòng dataset. Ưu tiên chữ rõ, không thu nhỏ; phần scenario chi tiết nói miệng.'
d.save(p)
print('Slide text and real-demo image guidance updated.')
