export default function AdminDenied() {
  return (
    <main className="admin-main">
      <section className="admin-panel admin-denied" role="alert">
        <div className="panel-heading">
          <p className="eyebrow">Quyền truy cập</p>
          <h1>Không có quyền truy cập</h1>
        </div>
        <p className="lede">
          Tài khoản của bạn không có quyền xem mục này. Hãy chọn mục được phép
          trong thanh điều hướng quản trị.
        </p>
      </section>
    </main>
  )
}
