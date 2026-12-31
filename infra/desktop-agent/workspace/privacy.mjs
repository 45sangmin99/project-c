// Agent/Sidecar와 API가 같은 검사를 쓴다. 원문은 예외나 로그에 넣지 않는다.
const privateName = /^(?:\.env(?:[.-].*)?|\.envrc|\.private|\.secrets?|\.password-store|\.codex|\.claude(?:\.json)?|\.credentials\.json|\.agents|\.git-credentials|\.gitconfig|\.netrc|\.npmrc|\.pypirc|\.gnupg|\.docker|\.kube|\.git|\.ssh|\.aws|\.config|\.azure|\.local|\.gemini|\.antigravity|\.agy|id_(?:rsa|ed25519|ecdsa)(?:\.pub)?|auth\.json|oauth_creds\.json|application_default_credentials\.json|credentials(?:\.json)?|secrets?\.(?:json|toml|yaml|yml)|\.bash_history|\.zsh_history)$|\.(?:key|pem|p12|pfx|jks|kdbx)$/i;
const skip = /^(?:node_modules|\.cache|__pycache__|\.venv|venv|dist|build|target|coverage|\.next|\.DS_Store|Thumbs\.db|\.sphinx-.*)$|\.pyc$/i;
const credential =
  /(?:-----BEGIN (?:[A-Z0-9 ]*PRIVATE KEY|OPENSSH)|\b(?:AKIA|ASIA)[0-9A-Z]{16}|\b(?:gh[pousr]_|github_pat_|sk-|ya29\.|AIza|1\/\/|xox[baprs]-|glpat-)[A-Za-z0-9_./+-]{6,}|eyJ[\w-]{5,}\.[\w-]+\.[\w-]+|\b(?:bearer|basic)\s+[^\s]+|(?:token|cookie|api[-_ ]?key|access[-_ ]?key|password|passwd|secret|authorization|oauth[-_ ]?code|비밀번호|인증[ ]?(?:코드|번호)|비밀[ ]?키|토큰|세션[ ]?키)\s*["']?\s*(?:[:=]|은|는)\s*\S|(?:authorization|set-cookie|x-api-key)\s*:|[\w+.-]{1,16}:\/\/[^/\s:]{1,128}:[^/\s]{1,256}@|[?&](?:code|(?:access|id|refresh|session)_token|device_code|x-(?:amz|goog)-(?:security-token|signature|credential)|signature|sig)=)/i;
const processData =
  /(?:^|[\s;|&])(?:printenv|env(?=\s*(?:$|[;|]))|export(?=\s+(?:-[px]|[A-Z_]\w*=)|\s*$)|declare\s+-[xp]|set(?=\s*(?:$|[;|])))(?=$|[\s;|&])|(?:^|[\s;/])(?:process\.env|os\.(?:environ|getenv)|\/?proc\/[^/\s]+\/environ)|\$\{?[A-Z_][A-Z0-9_]{2,}\}?|(?:^|\s)[A-Z_][A-Z0-9_]{2,}=["']?[^\s=]+/m;
const accountData =
  /accounts\.google\.com\/|(?:auth\.openai\.com|chatgpt\.com\/(?:activate|device)|claude\.ai\/oauth|(?:console\.anthropic|platform\.claude)\.com\/oauth)|\b(?:agy|codex|claude)\s+(?:auth|login|logout|setup-token)\b|\b4(?:\/|%2f)[a-z0-9_.~%+-]{10,}|\b1%2f%2f[\w.%+-]{10,}|(?:^|[\\/\s'"=])(?:\.env(?:\.[\w.-]+)?|\.codex|\.claude(?:\.json)?|\.credentials\.json|auth\.json|\.gemini|\.antigravity|\.agy|\.ssh|\.aws|oauth_creds\.json|application_default_credentials\.json)(?=[\\/\s'"=:]|$)/i;
const personal =
  /(?:^|\D)(?:\+?82[- .]?(?:0)?|0)(?:1[016789]|2|[3-6]\d)[- .]?\d{3,4}[- .]?\d{4}(?!\d)|(?:^|\D)\d{6}[- ]?[1-8]\d{6}(?!\d)|(?:^|\D)(?:\d{4}[- ]){3}\d{4}(?!\d)|(?:성명|실명|이름|지원자명|주민등록번호|여권번호|full[_ ]?name|real[_ ]?name|applicant[_ ]?name|user[_ ]?name)\s*["']?\s*(?:[:=]|은|는)\s*\S|(?:저는|제 이름은|지원자|담당자)\s*[가-힣]{2,4}(?:입니다|이에요|예요)|(?:^|[^\p{L}])(?:김|이|박|최|정|강|조|윤|장|임|한|오|신|서|권|황|안|송|전|고|문|손|홍|유|남|심|백|노|하|배|차|허|양)[가-힣]{1,3}\s*(?:씨|님|지원자|학생)(?:\s|$)|(?:^|[^\w])(?:[A-Za-z]:)?[\\/](?:Users|home)[\\/](?!agent[\\/]|candidate[\\/])[^\s\\/]+[\\/]/iu;

/** @param {string} name */
export function excluded(name) {
  return privateName.test(name) || skip.test(name);
}

/** @param {string} value */
export function sensitive(value) {
  const text = value.normalize('NFKC').replace(/[\u200b-\u200d\ufeff]/g, '');
  return credential.test(text) || accountData.test(text) || processData.test(text) ||
    (text.includes('@') && /[\w.+-]@[\w-]{1,64}(?:\.[\w-]{1,64})+/.test(text)) ||
    personal.test(text) || /(?:\[(?:민감정보 제외|이메일|전화번호|생략)\])/.test(text);
}

/** @param {string} path */
export function protectedPath(path) {
  return path.length > 1024 || /[\\\p{Cc}]/u.test(path) || sensitive(path) ||
    path.split('/').some((part) => !part || part === '.' || part === '..' || excluded(part));
}

/** @param {unknown} value @returns {boolean} */
export function unsafeInput(value, depth = 0) {
  if (depth > 12) return true;
  if (typeof value === 'string') return sensitive(value);
  if (Array.isArray(value)) return value.some(v => unsafeInput(v,depth+1));
  return !!value && typeof value === 'object' && Object.entries(value).some(([key,v]) =>
    /^(?:password|cookie|set-cookie|authorization|headers|credentials|token|secret|api[_-]?key|env|transcript_?path|(?:access|refresh|session|id)[_-]?token|device[_-]?code|client[_-]?secret|reasoning|thinking|chain_of_thought)$/i.test(key) || sensitive(key) || unsafeInput(v,depth+1));
}

export function clean(value, level = 0) {
  if (level > 12) return '[생략]';
  if (typeof value === 'string') return sensitive(value) ? '[민감정보 제외]' : value;
  if (Array.isArray(value)) return value.map((v) => clean(v, level + 1));
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !unsafeInput({[key]:null}))
        .map(([key, v]) => [key, clean(v, level + 1)]),
    );
  return value;
}

const HIDDEN = '[가림]';
const VALUE = String.raw`(?:\[가림\]|"[^"\n]*"|'[^'\n]*'|[^\s,;)}\]]+)`;
const ASSIGN = String.raw`["']?\s*(?::(?!:)|=(?![=>])|은(?=\s)|는(?=\s))\s*`;
// 비밀이 아닌 것이 분명한 환경 변수다. 값까지 남겨야 어떤 명령을 실행했는지 알 수 있다.
const plainVariable = /^(?:PORT|HOST|NODE_ENV|CI|DEBUG|LANG|LC_ALL|TZ|PYTHONPATH|PYTHONUNBUFFERED|FORCE_COLOR|NO_COLOR)$/;
const masks = [
  [/-----BEGIN (?:[A-Z0-9 ]*PRIVATE KEY|OPENSSH)[\s\S]*?(?:-----END [A-Z0-9 ]*-----|$)/g, HIDDEN],
  [/\b(?:AKIA|ASIA)[0-9A-Z]{16}|\b(?:gh[pousr]_|github_pat_|sk-|ya29\.|AIza|1\/\/|xox[baprs]-|glpat-)[A-Za-z0-9_./+-]{6,}|\beyJ[\w-]{5,}\.[\w-]+\.[\w-]+/g, HIDDEN],
  [/((?:authorization|set-cookie|cookie|x-api-key)\s*:\s*)[^\n"']+/gi, '$1' + HIDDEN],
  [/\b(bearer\s+)[\w.~+/=-]{8,}/gi, '$1' + HIDDEN],
  [/\b(basic\s+)(?=[\w+/]*[\d=])[\w+/]{8,}=*/gi, '$1' + HIDDEN],
  [new RegExp('((?:token|cookie|api[-_ ]?key|access[-_ ]?key|password|passwd|secret|authorization|oauth[-_ ]?code|비밀번호|인증 ?(?:코드|번호)|비밀 ?키|토큰|세션 ?키)' + ASSIGN + ')' + VALUE, 'gi'), '$1' + HIDDEN],
  [/([\w+.-]{1,16}:\/\/[^/\s:]{1,128}:)[^/\s]{1,256}(?=@)/g, '$1' + HIDDEN],
  [/([?&](?:code|(?:access|id|refresh|session)_token|device_code|x-(?:amz|goog)-(?:security-token|signature|credential)|signature|sig)=)[^&\s"'`]+/gi, '$1' + HIDDEN],
  [/\b4(?:\/|%2f)[a-z0-9_.~%+-]{10,}|\b1%2f%2f[\w.%+-]{10,}/gi, HIDDEN],
  [/(^|\s)([A-Z_][A-Z0-9_]{2,})=("[^"\n]*"|'[^'\n]*'|[^\s=]+)/g, (all, before, name, value) =>
    plainVariable.test(name) || /^\d{1,9}$/.test(value) ? all : before + name + '=' + HIDDEN],
  [/[\w.+-]{1,64}@[\w-]{1,64}(?:\.[\w-]{1,64})+/g, HIDDEN],
  [/(?<!\d)(?:\+?82[- .]?(?:0)?|0)(?:1[016789]|2|[3-6]\d)[- .]?\d{3,4}[- .]?\d{4}(?!\d)/g, HIDDEN],
  [/(?<!\d)\d{6}[- ]?[1-8]\d{6}(?!\d)|(?<!\d)(?:\d{4}[- ]){3}\d{4}(?!\d)/g, HIDDEN],
  [new RegExp('((?:성명|실명|이름|지원자명|주민등록번호|여권번호|full[_ ]?name|real[_ ]?name|applicant[_ ]?name|user[_ ]?name)' + ASSIGN + ')' + VALUE, 'gi'), '$1' + HIDDEN],
  [/((?:저는|제 이름은|지원자|담당자)\s*)[가-힣]{2,4}(?=입니다|이에요|예요)/g, '$1' + HIDDEN],
  [/(?<!\p{L})[김이박최정강조윤장임한오신서권황안송전고문손홍유남심백노하배차허양][가-힣]{1,3}(?=\s*(?:씨|님|지원자|학생)(?:\s|$))/gu, HIDDEN],
  [/((?:^|[^\w])(?:[A-Za-z]:)?[\\/](?:Users|home)[\\/])(?!agent[\\/]|candidate[\\/])[^\s\\/]+(?=[\\/])/gi, '$1' + HIDDEN],
];
const token = /-----BEGIN (?:[A-Z0-9 ]*PRIVATE KEY|OPENSSH)|\b(?:AKIA|ASIA)[0-9A-Z]{16}|\b(?:gh[pousr]_|github_pat_|sk-|ya29\.|AIza|xox[baprs]-|glpat-)[A-Za-z0-9_./+-]{6,}|eyJ[\w-]{5,}\.[\w-]+\.[\w-]+/;

/**
 * 비밀과 개인정보만 가리고 나머지 글은 남긴다. process.env.PORT처럼 이름만 적은 코드는 그대로 둔다.
 * Sidecar와 API가 차례로 적용하므로 두 번 가려도 결과가 같아야 한다.
 * 모양을 바꿔 숨긴 키가 남으면 null을 돌려주고, 부른 쪽은 글 전체를 버린다.
 * @param {string} value
 * @returns {string|null}
 */
export function mask(value) {
  let text = value.replace(/[\u200b-\u200d\ufeff]/g, '');
  for (const [pattern, replacement] of masks) text = text.replace(pattern, replacement);
  return token.test(text.normalize('NFKC')) ? null : text;
}
