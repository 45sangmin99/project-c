/**
 * 감독은 HTTPS, API 서버, 영상 저장소가 모두 있어야 동작한다.
 * 배포한 웹에는 아직 없으므로 PROCTORING=on으로 빌드하고 실행할 때만 켠다. 서버 컴포넌트에서만 부른다.
 */
export function isProctoringEnabled(): boolean {
  return (
    process.env.NODE_ENV === 'development' || process.env.PROCTORING === 'on'
  );
}
