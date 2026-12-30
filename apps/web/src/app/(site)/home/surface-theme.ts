// 앱 전반에 적용되는 기본 서식. 생성된 문서에서 자유롭게 재정의한다.
export const THEME = `
:root{--olive:#40513b;--green:#628141;--cream:#faf6ec;--orange:#e67e22;--line:#e5e5da;--ink:#283725}
*{box-sizing:border-box}
html{color-scheme:light}
body{margin:0;display:flow-root;background:#fff;color:var(--ink);font:15px/1.65 Pretendard,-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo",sans-serif;letter-spacing:-.025em;word-break:keep-all;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
h1,h2,h3,h4{line-height:1.32;letter-spacing:-.045em;text-wrap:balance}
h1{font-size:clamp(25px,3.7vw,34px);margin:0 0 26px}
h2{font-size:clamp(20px,2.7vw,25px);margin:24px 0 12px}
h3{font-size:18px;margin:18px 0 8px}
p{margin:8px 0;color:#4b5a46}
small{color:#65715e;font-size:13px}
button,input,select{font:inherit;letter-spacing:inherit;max-width:100%;padding:8px 13px;border-radius:9px;background:white;color:inherit;border:1px solid #d9decf;accent-color:var(--olive)}
button,select,summary,a,[data-click],[data-link]{cursor:pointer}
button:hover,button[aria-pressed=true]{background:#f2f5e9;border-color:#819970}
a[data-link]{font-weight:670;color:#476635;text-decoration:underline;text-decoration-color:#b2c6a4;text-underline-offset:4px}
a[data-link]:hover{color:#a34f0d}
summary{font-weight:650}
details{border-block-end:1px solid var(--line);padding:16px 0}
table{border-collapse:collapse;text-align:left;width:100%;font-size:14px}
th,td{text-align:inherit;border-block-end:1px solid var(--line);padding:14px 10px;vertical-align:top}
th{color:var(--olive);background:#f5f6ee}
:focus-visible{outline:2px solid #be590c;outline-offset:2px}
svg{max-width:100%}
@media(max-width:520px){body{font-size:14px}th,td{padding:9px 4px;font-size:13px}button{padding:7px}}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
`;
