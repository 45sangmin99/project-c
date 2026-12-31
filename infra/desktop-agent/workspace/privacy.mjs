// Agent/Sidecar와 API가 같은 검사를 쓴다. 원문은 예외나 로그에 넣지 않는다.
const privateName = /^(?:\.env(?:[.-].*)?|\.envrc|\.private|\.secrets?|\.password-store|\.codex|\.claude(?:\.json)?|\.credentials\.json|\.agents|\.git-credentials|\.gitconfig|\.netrc|\.npmrc|\.pypirc|\.gnupg|\.docker|\.kube|\.git|\.ssh|\.aws|\.config|\.azure|\.local|\.gemini|\.antigravity|\.agy|id_(?:rsa|ed25519|ecdsa)(?:\.pub)?|auth\.json|oauth_creds\.json|application_default_credentials\.json|credentials(?:\.json)?|secrets?\.(?:json|toml|yaml|yml)|\.bash_history|\.zsh_history)$|\.(?:key|pem|p12|pfx|jks|kdbx)$/i;
const skip = /^(?:node_modules|\.cache|__pycache__|\.venv|venv|dist|build|target|coverage|\.next|\.DS_Store|Thumbs\.db|\.sphinx-.*)$|\.pyc$/i;
// 자격 증명, 계정 설정 및 덤프는 부분 추출하지 않는다. 로그인 PTY는 이 경로로 들어오지 않는다.
const privateBlock = /-----\s*(?:BEGIN|END) [A-Z0-9 ]*(?:PRIVATE KEY|OPENSSH)|\[(?:민감정보 제외|이메일|전화번호|생략)\]/i;
const secretToken = /\b(?:AKIA|ASIA)[0-9A-Z]{16}|\b(?:gh[pousr]_|github_pat_|sk-|ya29\.|AIza|1\/\/|xox[baprs]-|glpat-)[A-Za-z0-9_./+=-]{6,}|eyJ[\w-]{5,}\.[\w-]+\.[\w-]+/i;
const labels = /(?:token|cookie|api[-_ ]?key|access[-_ ]?key(?:[-_ ]?id)?|password|passwd|secret(?:[-_ ]?key)?|authorization|oauth[-_ ]?code|device[-_ ]?code|비밀번호|인증[ ]?(?:코드|번호|키|값)|비밀[ ]?키|토큰|세션[ ]?키)/i;
const assignment = new RegExp(labels.source + String.raw`(?:\s*["'])?\s*(?:[:=]|은|는)\s*\S`, 'i');
const authScheme = /\b(?:bearer|basic)\s+\S+/i;
const authHeader = /(?:authorization|set-cookie|x-api-key)\s*:/i;
const secretFlag = new RegExp(String.raw`--` + labels.source + String.raw`[ \t]+\S`,'i');
const privateUrl = /[\w+.-]{1,16}:\/\/[^/\s:]{1,128}:[^/\s]{1,256}@|[?&](?:code|(?:access|id|refresh|session)_token|device_code|x-(?:amz|goog)-(?:security-token|signature|credential)|signature|sig)=/i;
const processData =
  /(?:^|[\s;|&])(?:printenv|env(?=\s*(?:$|[;|]))|export(?=\s+(?:-[px]|[A-Z_]\w*=)|\s*$)|declare\s+-[xp]|set(?=\s*(?:$|[;|])))(?=$|[\s;|&])|(?:^|[\s;/])(?:process\.env|os\.(?:environ|getenv)|\/?proc\/[^/\s]+\/environ)|\$\{?[A-Z_][A-Z0-9_]{2,}\}?/m;
const setting = /(?:^|[\s;|&])[A-Z_][A-Z0-9_]{2,}=(?![+-]?(?:\d{1,8}(?:\.\d+)?|true|false)(?![a-zA-Z0-9_.+-]))[^\s=]+/m;
const accountData =
  /accounts\.google\.com\/|(?:auth\.openai\.com|chatgpt\.com\/(?:activate|device)|claude\.ai\/oauth|(?:console\.anthropic|platform\.claude)\.com\/oauth)|\b(?:agy|codex|claude)\s+(?:auth|login|logout|setup-token)\b|\b4(?:\/|%2f)[a-z0-9_.~%+-]{10,}|\b1%2f%2f[\w.%+-]{10,}|(?:^|[\\/\s'"=])(?:\.env(?:[.-][\w.-]+)?|\.envrc|\.codex|\.claude(?:\.json)?|\.credentials\.json|auth\.json|\.gemini|\.antigravity|\.agy|\.ssh|\.aws|\.netrc|\.npmrc|\.git-credentials|oauth_creds\.json|application_default_credentials\.json)(?=[\\/\s'"=:]|$)/i;
const mailbox = /[\w.+-]@[\w-]{1,64}(?:\.[\w-]{1,64})+/;
const number = /(?<!\d)(?:(?:\+?82[- .]?(?:0)?|0)(?:1[016789]|2|[3-6]\d)[- .]?\d{3,4}[- .]?\d{4}|\d{6}[- ]?[1-8]\d{6}|(?:\d{4}[- ]){3}\d{4})(?!\d)/;
const personal =
  /(?:성명|실명|이름|지원자명|주민등록번호|여권번호|full[_ ]?name|real[_ ]?name|applicant[_ ]?name|user[_ ]?name)(?:\s*["'])?\s*(?:[:=]|은|는)\s*\S|(?:저는|제 이름은|지원자|담당자)\s*[가-힣]{2,4}(?:입니다|이에요|예요)|(?:^|[^\p{L}])(?:김|이|박|최|정|강|조|윤|장|임|한|오|신|서|권|황|안|송|전|고|문|손|홍|유|남|심|백|노|하|배|차|허|양)[가-힣]{1,3}\s*(?:씨|님|지원자|학생)(?:\s|$)|(?:^|[^\w])(?:[A-Za-z]:)?[\\/](?:Users|home)[\\/](?!agent[\\/]|candidate[\\/])[^\s\\/]+[\\/]/iu;

const mask = '[가림]';
const normalize = value => value.normalize('NFKC').replace(/[\u200b-\u200d\ufeff]/g, '');
// 타입 선언과 특정 환경변수에 대한 코드상 참조에는 실제 값이 없다. 대입·덤프는 제외한다.
function syntax(text) {
  return text
    .replace(/([(,][ \t]*)username[ \t]*:[ \t]*(?:str|string)\b(?=[ \t]*[,)=])/gi, '$1param')
    .replace(/\b(?:process\.env\.[a-zA-Z_]\w*|(?:process\.env|os\.environ)\[['"][a-zA-Z_]\w*['"]\]|os\.(?:getenv|environ\.get)\(['"][a-zA-Z_]\w*['"]\))(?!\w|[ \t]*=(?!=))/g, 'variable');
}

/** @param {string} name */
export function excluded(name) {
  return privateName.test(name) || skip.test(name);
}

/** @param {string} value */
export function sensitive(value) {
  const text = normalize(value);
  const code = syntax(text);
  return privateBlock.test(text) || accountData.test(text) || processData.test(code) ||
    setting.test(text) || secretToken.test(text) || authScheme.test(text) ||
    authHeader.test(text) || assignment.test(text) || secretFlag.test(text) ||
    privateUrl.test(text) || mailbox.test(text) || number.test(text) || personal.test(code);
}

/** @param {string} value */
export function hasMask(value) {
  return normalize(value).includes(mask);
}

// 인용부호와 이스케이프가 있는 값은 끝까지 한 번에 치환한다. 경계가 모호한 경우에는 보내지 않는다.
const atom = String.raw`(?:"(?:[^"\\\r\n]|\\.)*"|'(?:[^'\\\r\n]|\\.)*'|[^\s"'\x60{}\[\],;]+)`;
const pair = new RegExp(String.raw`(?:(?<![\w.-])[\w.-]{0,96}` + labels.source +
  String.raw`(?:[ \t]*["'])?[ \t]*(?:[:=]|은|는)[ \t]*|--` + labels.source +
  String.raw`[ \t]+)(?:(?:bearer|basic)[ \t]+)?` + atom, 'gi');
const envPair = new RegExp(String.raw`(^|[\s;|&])[A-Z_][A-Z0-9_]{2,}=` + atom,'gm');
const credentialUrl = /(?:[\w+.-]{1,16}:\/\/|[?&])[^ \t\r\n<>"']+/gi;
const globalNumber = new RegExp(number.source, 'g');
const globalToken = new RegExp(secretToken.source, 'gi');

/**
 * 전송·기록용 복사본에만 적용한다. 민감한 본문만 남거나 안전하게 나눌 수 없으면 null을 반환한다.
 * @param {string} value
 * @returns {string|null}
 */
export function redactText(value) {
  if (/\p{Cc}/u.test(value.replace(/[\n\r\t]/g, ''))) return null;
  const text = normalize(value);
  if (!sensitive(text)) return hasMask(text) && !useful(text) ? null : value;
  if (privateBlock.test(text) || accountData.test(text) || processData.test(syntax(text)) ||
      /(?:[:=]|은|는)[ \t]*\r?\n\s*\S/.test(text) && authHeader.test(text)) return null;

  const result = text
    .replace(credentialUrl, url => privateUrl.test(url) ? mask : url)
    .replace(/\bauthorization[ \t]*:[ \t]*(?:bearer|basic|token)[ \t]+[a-z0-9._~+\/=-]+(?=[\s,;'"|]|$)/gi,mask)
    // 다른 인증 스킴과 쿠키는 여러 개의 값이 한 행에 올 수 있다.
    .replace(/(?:authorization|set-cookie|cookie)[ \t]*["']?[ \t]*[:=][^\r\n]*/gi,mask)
    .replace(/(?:성명|실명|이름|지원자명)[ \t]*(?:[:=]|은|는)[ \t]*[가-힣]{2,4}(?=[,;.!?\r\n]|$)/g,mask)
    .replace(/(?:저는|제 이름은|지원자|담당자)[ \t]*[가-힣]{2,4}(?:입니다|이에요|예요)/g,mask)
    .replace(pair,mask)
    .replace(/\b(?:bearer|basic)[ \t]+[^\s,;]+/gi,mask)
    .replace(envPair,(entry,prefix) => setting.test(entry) ? prefix+mask : entry)
    .replace(globalToken,mask)
    .replace(/[\w.+-]{1,256}@[\w-]{1,64}(?:\.[\w-]{1,64})+/g,mask)
    .replace(globalNumber,mask);
  return !sensitive(result) && useful(result) ? result : null;
}

// 셸 맨 앞의 대입은 숫자와 불리언도 실행 환경값이다. 소스의 수치 상수와 구분한다.
export function redactCommand(value) {
  const text = redactText(value);
  if (text === null) return null;
  const command = text.replace(envPair, (entry, prefix) => prefix+mask);
  return hasMask(command) && !useful(command) ? null : command;
}

function useful(value) {
  return /[\p{L}\p{N}]/u.test(value.replaceAll(mask,''));
}

/** @param {string} path */
export function protectedPath(path) {
  return path.length > 1024 || /[\\\p{Cc}]/u.test(path) || sensitive(path) || hasMask(path) ||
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
  if (typeof value === 'string') return redactText(value) ?? '[민감정보 제외]';
  if (Array.isArray(value)) return value.map((v) => clean(v, level + 1));
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !unsafeInput({[key]:null}))
        .map(([key, v]) => [key, clean(v, level + 1)]),
    );
  return value;
}
