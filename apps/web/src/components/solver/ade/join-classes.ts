/** 조건에 맞는 클래스만 이어 붙인다. */
export function joinClasses(
  ...classes: readonly (string | false | null | undefined)[]
): string {
  return classes.filter(Boolean).join(' ');
}
