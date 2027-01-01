/**
 * 브라우저에서 API로 바꿀 내용을 보낸다. 서버가 거절한 것은 상태 코드로 알려 주고,
 * 네트워크가 끊겼으면 null이다.
 */
export async function sendJson(
  method: 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<Response | null> {
  try {
    return await fetch(`/api${path}`, {
      method,
      ...(body !== undefined && {
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
  } catch (error) {
    reportError(error);
    return null;
  }
}
