export const PASSWORD_CONFIRMATION_MISMATCH =
  'Mật khẩu xác nhận không khớp. Vui lòng nhập lại.'

export function applyFieldError<Field extends string>(
  field: Field | undefined,
  message: string,
  setters: Record<Field, (message: string) => void>,
  setForm: (message: string) => void,
): void {
  if (field && field in setters) {
    setters[field](message)
  } else {
    setForm(message)
  }
}
