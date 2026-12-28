/** 고칠 입력이나 버튼을 화면 가운데로 옮기고 바로 쓸 수 있게 한다. */
export function focusField(id: string): void {
  const field = document.getElementById(id);
  field?.scrollIntoView({ block: 'center' });
  field?.focus({ preventScroll: true });
}
