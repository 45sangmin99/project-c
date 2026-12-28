/**
 * 감독은 HTTPS, API 서버, 영상 저장소가 모두 있어야 동작한다.
 * 준비된 서버만 PROCTORING=on으로 실행한다. 빌드할 때 만들어 두는 화면에는 빌드할 때의 값이 남으므로, 켜고 끄는 데
 * 따라 달라지는 화면은 connection()으로 요청마다 만든다. 서버 컴포넌트에서만 부른다.
 */
export function isProctoringEnabled(): boolean {
  return (
    process.env.NODE_ENV === 'development' || process.env.PROCTORING === 'on'
  );
}
