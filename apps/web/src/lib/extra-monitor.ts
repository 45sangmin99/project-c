/**
 * TV에 연결해 시연하는 동안 모니터가 두 대 이상이어도 막지 않는다. EXTRA_MONITOR_UNTIL에 끝나는 시각을 적으며, 그 전에
 * 시작하는 모든 응시에 적용된다. 값이 없거나 시각으로 읽을 수 없으면 막는다. 요청마다 만드는 서버 컴포넌트에서만 부른다.
 */
export function isExtraMonitorAllowed(): boolean {
  return Date.now() < Date.parse(process.env.EXTRA_MONITOR_UNTIL ?? '');
}
