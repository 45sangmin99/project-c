import { z } from 'zod';

const stateSchema = z.object({
  port: z.number().optional(),
  path: z.string().startsWith('/'),
  /** 최근에 본 경로. 새것이 앞에 온다. */
  recent: z.array(z.string()),
});
export type PreviewState = z.infer<typeof stateSchema>;

const MAX_RECENT = 6;

/** 미리보기 탭의 번호. 어느 워크트리에서 열었는지 함께 담아, 서버를 켤 때 그 폴더에서 켠다. */
export function previewId(tree: string): string {
  return `${tree}:${crypto.randomUUID()}`;
}
export function previewTree(id: string): string {
  return id.slice(0, id.lastIndexOf(':'));
}

/** 적은 것을 서버의 경로로 바꾼다. 주소를 통째로 붙여 넣어도 경로만 쓴다. */
export function toPath(text: string): string {
  const trimmed = text
    .trim()
    .replace(/^https?:\/\/[^/?#]*/i, '')
    .replace(/#.*$/, '');
  return '/' + trimmed.replace(/^\/+/, '');
}

export function visit(state: PreviewState, path: string): PreviewState {
  return {
    ...state,
    path,
    recent: [path, ...state.recent.filter((item) => item !== path)].slice(
      0,
      MAX_RECENT,
    ),
  };
}

export function parsePreview(text: string | null): PreviewState {
  try {
    return stateSchema.parse(JSON.parse(text ?? ''));
  } catch {
    return { path: '/', recent: [] };
  }
}

/** JSON이면 읽기 좋게 줄을 나눈다. 큰 수가 달라지지 않게, 되돌려 같지 않으면 받은 그대로 둔다. */
export function prettify(text: string, type: string): string {
  if (!/json/i.test(type)) {
    return text;
  }
  try {
    const value: unknown = JSON.parse(text);
    const compact = (source: string) => source.replace(/\s+/g, '');
    return compact(JSON.stringify(value)) === compact(text)
      ? JSON.stringify(value, null, 2)
      : text;
  } catch {
    return text;
  }
}
