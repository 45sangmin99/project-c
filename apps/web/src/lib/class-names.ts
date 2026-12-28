/** 조건에 따라 붙는 클래스 이름을 하나로 합친다. */
export function joinClassNames(
  ...names: readonly (string | false | undefined)[]
): string {
  return names.filter(Boolean).join(' ');
}
