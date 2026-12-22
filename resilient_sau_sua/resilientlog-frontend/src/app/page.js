import Link from "next/link";

const demoSteps = [
  { number: "01", title: "Chọn hai điểm ở Bình Tân", text: "Dùng danh mục điểm có tên hoặc chọn điểm đi bằng GPS thiết bị." },
  { number: "02", title: "Tạo tuyến và chạy GPS", text: "Dijkstra tạo tuyến cơ sở; GPS mô phỏng chạy nhanh để trình diễn." },
  { number: "03", title: "Xem cảnh báo và quyết định", text: "Đối chiếu dữ liệu lịch sử, xem Yen đề xuất rồi chọn giữ hoặc đổi tuyến." },
];

export default function Home() {
  return (
    <main className="rl-portal">
      <header className="rl-portal-header">
        <Link className="rl-portal-brand" href="/" aria-label="ResilientLog trang chủ">
          <span className="rl-portal-logo">R</span>
          <span><strong>RESILIENTLOG</strong><small>ROUTE RISK ADVISORY</small></span>
        </Link>
        <nav className="rl-portal-nav" aria-label="Điều hướng chính">
          <Link href="/driver">Driver</Link>
          <Link href="/admin">Admin</Link>
          <Link className="rl-portal-nav-cta" href="/driver">Mở bản demo <span aria-hidden="true">↗</span></Link>
        </nav>
      </header>

      <section className="rl-portal-hero">
        <div className="rl-portal-hero-copy">
          <div className="rl-portal-eyebrow"><span/> BÌNH TÂN · THEO DÕI HÀNH TRÌNH</div>
          <h1>Biết trước tuyến đường có <em>dữ liệu ngập lịch sử.</em></h1>
          <p>ResilientLog kết hợp GPS, bản đồ đường OSM và dữ liệu lịch sử để cảnh báo tài xế, tính tuyến thay thế và lưu lại quyết định.</p>
          <div className="rl-portal-actions">
            <Link className="rl-portal-button primary" href="/driver">Bắt đầu với Driver <span aria-hidden="true">→</span></Link>
            <Link className="rl-portal-button secondary" href="/admin">Mở bảng Admin</Link>
          </div>
          <div className="rl-portal-proof"><span className="rl-portal-proof-icon">✓</span><span>Dữ liệu chuyến và GPS được lưu qua Backend vào PostgreSQL khi chạy Connected Mode.</span></div>
        </div>

        <aside className="rl-portal-demo-card" aria-label="Các bước trình diễn MVP">
          <div className="rl-portal-card-top"><span>KỊCH BẢN TRÌNH DIỄN</span><span className="rl-portal-live"><i/> MVP</span></div>
          <div className="rl-portal-route">
            <div className="rl-portal-route-markers"><i/><b/><i/></div>
            <div><small>ĐIỂM ĐI</small><strong>AEON Mall · Cổng D5</strong><small className="to-label">ĐIỂM ĐẾN</small><strong>Co.opmart · Đường 19</strong></div>
          </div>
          <div className="rl-portal-divider"/>
          <ol className="rl-portal-steps">
            {demoSteps.map((step) => <li key={step.number}><span>{step.number}</span><div><strong>{step.title}</strong><small>{step.text}</small></div></li>)}
          </ol>
          <div className="rl-portal-advisory"><span aria-hidden="true">!</span><p>Dữ liệu lịch sử là thông tin tham khảo; không xác nhận đường đang ngập ở thời điểm hiện tại.</p></div>
        </aside>
      </section>

      <section className="rl-portal-workspaces" aria-label="Các giao diện của hệ thống">
        <Link className="rl-portal-workspace driver" href="/driver">
          <span className="rl-portal-workspace-icon">↗</span><div><small>01 · TÀI XẾ</small><strong>Driver</strong><p>Tạo Session, chọn điểm đi/đến, mô phỏng GPS và quyết định tuyến.</p></div><span className="rl-portal-arrow" aria-hidden="true">→</span>
        </Link>
        <Link className="rl-portal-workspace admin" href="/admin">
          <span className="rl-portal-workspace-icon">▤</span><div><small>02 · ĐIỀU PHỐI</small><strong>Admin</strong><p>Tra cứu Session thực, GPS sample, cảnh báo và nhật ký quyết định.</p></div><span className="rl-portal-arrow" aria-hidden="true">→</span>
        </Link>
      </section>

      <footer className="rl-portal-footer"><span>RESILIENTLOG · MVP DEMO</span><span>Next.js · FastAPI · PostgreSQL · PostGIS</span></footer>
    </main>
  );
}
