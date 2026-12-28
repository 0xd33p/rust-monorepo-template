export const PASSWORD_CONFIRMATION_MISMATCH =
  'Mật khẩu xác nhận không khớp. Vui lòng nhập lại.'

export function applyFieldError<Field extends string>(
  field: Field | undefined,
  message: string,
  setters: Partial<Record<Field, (message: string) => void>>,
  setForm: (message: string) => void,
): void {
  const setter = field ? setters[field] : undefined
  if (setter) {
    setter(message)
  } else {
    setForm(message)
  }
}
