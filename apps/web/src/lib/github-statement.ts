import type { PracticeManifest } from './practice-catalog';

interface DocumentSource {
  readonly repo: string;
  readonly commit: string;
  readonly path: string;
}

/** 원문이 참조하는 도표와 명세도 같은 커밋에서 연다. 코드 블록은 그대로 둔다. */
function formatMarkdown(markdown: string, source: DocumentSource): string {
  const { repo, commit, path } = source;
  const raw = 'https://raw.githubusercontent.com/' + repo + '/' + commit + '/';
  const root = 'https://github.com/' + repo;
  let fence = '';
  return markdown
    .split(/\r?\n/)
    .map((line) => {
      const marker = line.match(/^\s*(`{3,}|~{3,})/u)?.[1];
      if (marker || fence) {
        if (!fence && marker) fence = marker;
        else if (marker?.startsWith(fence)) fence = '';
        return line;
      }
      // GitHub에서 보이지 않는 마크다운 주석은 문제 설명에도 표시하지 않는다.
      if (/^\s*\[\/\/\]:\s*#/.test(line)) return '';
      return line
        .replace(/<br\s*\/?>/gi, '  \n')
        .replace(
          /(!?\[[^\]\n]*\]\()([^\s)]+)(\))/g,
          (_, before: string, link: string, after: string) => {
            const label = before.slice(before.startsWith('!') ? 2 : 1, -2);
            if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(link)) {
              const target = URL.parse(link, raw);
              if (
                !target ||
                !['https:', 'http:', 'mailto:'].includes(target.protocol)
              )
                return label;
              return before + target.href + after;
            }
            const file = new URL(
              link.replace(/^\/+/, ''),
              raw + (link.startsWith('/') ? '' : path),
            );
            if (!file.href.startsWith(raw)) return label;
            const relative = file.href.substring(raw.length);
            const prefix = file.pathname.endsWith('/') ? '/tree/' : '/blob/';
            const url = before.startsWith('!')
              ? file.href
              : root + prefix + commit + '/' + relative;
            return before + url + after;
          },
        );
    })
    .join('\n')
    .trim();
}

async function readDocument(source: DocumentSource): Promise<string> {
  const { repo, commit, path } = source;
  const response = await fetch(
    'https://raw.githubusercontent.com/' + repo + '/' + commit + '/' + path,
    {
      cache: 'force-cache',
      signal: AbortSignal.timeout(5000),
      redirect: 'error',
    },
  );
  if (!response.ok) throw Error('공개 지문을 가져오지 못했습니다.');
  return formatMarkdown(await response.text(), source);
}

/** 명세·답변 양식 중 한 파일이라도 누락되면 전체 로컬 지문을 사용한다. */
export async function getGitHubStatement(
  practice: PracticeManifest,
): Promise<string | undefined> {
  const match = practice.sourceUrl?.match(
    /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/blob\/([a-f0-9]{40})\/([^?#]+\.md)$/,
  );
  if (!match || !practice.originalMarkdown) return;
  const [, repo, commit, primary] = match;
  const paths = [primary, ...(practice.supplementalMarkdown ?? [])];
  try {
    const documents = await Promise.all(
      paths.map((path) => readDocument({ repo, commit, path })),
    );
    if (documents.every(Boolean)) return documents.join('\n\n---\n\n');
  } catch {
    return;
  }
}
