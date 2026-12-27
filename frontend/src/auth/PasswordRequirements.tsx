interface PasswordRequirementsProps {
  id: string
}

export default function PasswordRequirements({
  id,
}: PasswordRequirementsProps) {
  return (
    <ul id={id} className="requirements">
      <li>Từ 15 đến 128 ký tự.</li>
      <li>Khoảng trắng và mọi ký tự đều được phép.</li>
      <li>Không yêu cầu chữ hoa, chữ số hay ký hiệu đặc biệt.</li>
      <li>Không dùng mật khẩu phổ biến.</li>
    </ul>
  )
}
