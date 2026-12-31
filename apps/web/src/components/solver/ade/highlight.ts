export type TokenKind =
  'plain' | 'comment' | 'string' | 'keyword' | 'number' | 'call';
export interface Token {
  readonly kind: TokenKind;
  readonly text: string;
}
interface Language {
  readonly comment: string;
  readonly keywords: string;
}

const quoted = String.raw`"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'`;
const slash = String.raw`\/\*[\s\S]*?\*\/|\/\/.*`;
const script: Language = {
  comment: slash,
  keywords:
    'import|from|export|default|async|await|function|return|const|let|var|for|of|in|if|else|while|switch|case|break|continue|throw|try|catch|finally|class|extends|implements|type|interface|readonly|new|this|typeof|instanceof|null|undefined|true|false',
};
const python: Language = {
  comment: '#.*',
  keywords:
    'import|from|as|def|class|return|if|elif|else|for|while|in|not|and|or|is|None|True|False|with|try|except|finally|raise|lambda|yield|async|await|pass|break|continue|global|assert',
};
const jvm: Language = {
  comment: slash,
  keywords:
    'import|package|public|private|protected|static|final|void|class|interface|enum|record|extends|implements|new|return|if|else|for|while|switch|case|break|continue|throw|throws|try|catch|finally|null|true|false|this|super|val|var|fun|when|object|data|int|long|double|boolean|char',
};
const data: Language = { comment: '(?!)', keywords: 'true|false|null' };
const settings: Language = { comment: '#.*', keywords: 'true|false|null' };
const query: Language = {
  comment: String.raw`--.*|\/\*[\s\S]*?\*\/`,
  keywords:
    'select|from|where|and|or|not|null|insert|into|values|update|set|delete|create|table|index|primary|key|join|left|right|inner|on|group|by|order|limit|as|distinct|having|SELECT|FROM|WHERE|AND|OR|NOT|NULL|INSERT|INTO|VALUES|UPDATE|SET|DELETE|CREATE|TABLE|INDEX|PRIMARY|KEY|JOIN|LEFT|RIGHT|INNER|ON|GROUP|BY|ORDER|LIMIT|AS|DISTINCT|HAVING',
};
const languages: Readonly<Record<string, Language>> = {
  js: script,
  mjs: script,
  cjs: script,
  jsx: script,
  ts: script,
  mts: script,
  tsx: script,
  javascript: script,
  typescript: script,
  py: python,
  python,
  java: jvm,
  kt: jvm,
  kts: jvm,
  gradle: jvm,
  json: data,
  yaml: settings,
  yml: settings,
  toml: settings,
  sh: settings,
  bash: settings,
  sql: query,
};
/** 이보다 긴 파일은 입력할 때마다 색을 다시 칠하면 느려진다. */
const MAX_LENGTH = 200_000;

/** 글을 색칠할 조각으로 나눈다. 모르는 언어는 색 없이 통째로 돌려준다. */
export function highlight(text: string, language: string): Token[] {
  const name = language.toLowerCase();
  if (!Object.hasOwn(languages, name) || text.length > MAX_LENGTH) {
    return [{ kind: 'plain', text }];
  }
  const { comment, keywords } = languages[name];
  const pattern = new RegExp(
    `(?<comment>${comment})|(?<string>\`(?:\\\\.|[^\`\\\\])*\`|${quoted})|\\b(?<keyword>${keywords})\\b|\\b(?<number>\\d+(?:\\.\\d+)?)\\b|\\b(?<call>[A-Za-z_]\\w*)(?=\\()`,
    'g',
  );
  const tokens: Token[] = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) {
      tokens.push({ kind: 'plain', text: text.slice(last, match.index) });
    }
    const { groups } = match;
    tokens.push({
      kind: groups?.comment
        ? 'comment'
        : groups?.string
          ? 'string'
          : groups?.keyword
            ? 'keyword'
            : groups?.number
              ? 'number'
              : 'call',
      text: match[0],
    });
    last = match.index + match[0].length;
  }
  if (last < text.length) {
    tokens.push({ kind: 'plain', text: text.slice(last) });
  }
  return tokens;
}

export function languageOf(path: string): string {
  return path.slice(path.lastIndexOf('.') + 1);
}
