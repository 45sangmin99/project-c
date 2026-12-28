// 인증 PTY 자체는 이 함수로도 보내지 않는다.
const secret =
  /(?:-----BEGIN (?:[A-Z ]*PRIVATE KEY|OPENSSH)|\b(?:AKIA|ASIA)[0-9A-Z]{16}|\b(?:gh[pousr]_|github_pat_|sk-|ya29\.|AIza|1\/\/)[A-Za-z0-9_./+-]{12,}|eyJ[\w-]{8,}\.[\w-]+\.[\w-]+|\b(?:bearer|basic)\s+[\w-]{8,}|(?:token|cookie|access[_-]?key|api[_-]?key|password|secret|authorization|refresh[_-]?token)\s*["']?\s*[:=]\s*["']?[^\s"']{4,}|accounts\.google\.com\/|[?&](?:code|access_token|X-Amz-Signature)=|\bagy\s+login\b|\b\d{6}-[1-4]\d{6}\b)/i;
export function sensitive(text) {
  return secret.test(text);
}
export function clean(value, level = 0) {
  if (level > 12) return '[생략]';
  if (typeof value === 'string') {
    if (sensitive(value)) return '[민감정보 제외]';
    return value
      .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[이메일]')
      .replace(/\b01[016789][- ]?\d{3,4}[- ]?\d{4}\b/g, '[전화번호]');
  }
  if (Array.isArray(value)) return value.map((v) => clean(v, level + 1));
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .filter(
          ([key]) =>
            !/^(?:password|cookie|authorization|headers|credentials|token|secret|api[_-]?key|env|transcriptPath|accessToken|refreshToken)$/i.test(
              key,
            ),
        )
        .map(([key, v]) => [key, clean(v, level + 1)]),
    );
  return value;
}
export function excluded(name) {
  return /^(?:node_modules|\.git|\.ssh|\.aws|\.config|\.cache|\.local|\.gemini|\.antigravity|\.agy|\.env(?:\..*)?|\.npmrc|\.netrc|auth\.json|credentials(?:\.json)?|__pycache__|\.venv|venv|dist|build|target|coverage|\.next|\.DS_Store|Thumbs\.db|\.sphinx-.*)$|\.(?:key|pem|p12|pfx|pyc)$/i.test(
    name,
  );
}
