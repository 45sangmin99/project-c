import { afterEach, expect, test, vi } from 'vitest';
import { type GenerationAction } from '@project-c/contracts';
import {
  loadTrial,
  trialExample,
  trialRequest,
  trialScope,
} from './generation-trial';

function tab() {
  const saved = new Map<string, string>();
  const sessionStorage = {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => {
      saved.set(key, value);
    },
  };
  vi.stubGlobal('window', { sessionStorage });
  return saved;
}
const create = {
  action: 'create',
  kind: 'auto',
  assessment: 'application',
  level: '중급',
  prompt: '강의 등록 명단과 입금 내역에서 누락된 신청을 찾아줘',
  ids: [],
  key: crypto.randomUUID(),
} satisfies GenerationAction;

const params = new URLSearchParams({
  view: 'draft',
  page: '2',
  assessment: 'application',
  q: '물류 & 배송',
});
const record = {
  id: crypto.randomUUID(),
  title: '물류 & 배송 과제',
  revision: 1,
  assessment: 'application',
  state: 'PASSED',
  error: null,
  published: null,
  created: '2027-01-02',
  manageable: false,
  canInspect: false,
};
const page = {
  jobs: [record],
  sources: [],
  health: {
    preview: false,
    trialRaon: true,
    assessmentReady: true,
    online: true,
    stopped: false,
    indexed: 0,
    revision: 1,
    automatic: false,
    publishing: false,
    validated: [],
    fault: null,
    calls: 1,
    limit: 5,
  },
  catalog: { all: 21, draft: 18, public: 3, total: 16, page: 2, pageSize: 15 },
};
afterEach(() => vi.unstubAllGlobals());

test('예시 상세는 네트워크 및 세션 저장소에 쓰지 않는다', () => {
  const storage = tab();
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  expect(trialExample(create)).toMatchObject({
    previewSource: 'example',
    prompt: create.prompt,
    report: null,
  });
  expect(storage.size).toBe(0);
  expect(fetcher).not.toHaveBeenCalled();
});

test('예시가 남아 있어도 검색 조건에 해당하는 서버 한 페이지만 표시한다', async () => {
  const storage = tab();
  storage.set(
    'sphinx:operator:generation:samples:v1',
    JSON.stringify([trialExample(create)]),
  );
  const fetcher = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json(page),
  );
  vi.stubGlobal('fetch', fetcher);
  expect(await loadTrial(params)).toEqual(page);
  expect(fetcher).toHaveBeenCalledTimes(1);
  const [url, init] = fetcher.mock.calls[0];
  expect(url).toBe('/api/admin/generation-trial?' + params.toString());
  expect(init.method).toBe('GET');
  const scope = trialScope();
  expect(new Headers(init.headers).get('x-sphinx-trial')).toBe(scope);
  expect(url).not.toContain(scope);
  expect(trialScope()).toBe(scope);
  tab();
  expect(trialScope()).not.toBe(scope);
});

test('초안 조회, 생성, 업로드, 재시도, 삭제는 모두 테스트 전용 API만 사용한다', async () => {
  tab();
  const fetcher = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({ id: record.id }, { status: 202 }),
  );
  vi.stubGlobal('fetch', fetcher);
  const scope = trialScope();
  await trialRequest(scope, '/' + record.id);
  expect(fetcher.mock.calls[0][0]).toBe(
    '/api/admin/generation-trial/' + record.id,
  );
  const actions: GenerationAction[] = [
    create,
    { action: 'publish', key: crypto.randomUUID(), id: record.id },
    { action: 'retry', key: crypto.randomUUID(), id: record.id },
    {
      action: 'delete',
      key: crypto.randomUUID(),
      id: record.id,
      state: 'PASSED',
    },
  ];
  for (const action of actions) {
    await trialRequest(scope, '', action);
    expect(fetcher).toHaveBeenLastCalledWith(
      '/api/admin/generation-trial',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify(action),
        redirect: 'error',
      }),
    );
  }
  for (const [, init] of fetcher.mock.calls) {
    expect(new Headers(init.headers).get('x-sphinx-trial')).toBe(scope);
  }
});

test.each([401, 404, 503])(
  '테스트 API가 %s이면 예시나 정식 API로 대체하지 않는다',
  async (status) => {
    tab();
    const fetcher = vi.fn(async () => new Response(null, { status }));
    vi.stubGlobal('fetch', fetcher);
    await expect(loadTrial(params)).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(1);
  },
);
test('예시 모드 응답과 테스트 관리자 식별자 저장 실패를 명확히 알린다', async () => {
  tab();
  const fetcher = vi.fn(async () =>
    Response.json({ ...page, health: { ...page.health, preview: true } }),
  );
  vi.stubGlobal('fetch', fetcher);
  await expect(loadTrial(params)).rejects.toThrow('설정을 확인');
  vi.stubGlobal('window', {
    get sessionStorage() {
      throw Error();
    },
  });
  await expect(loadTrial(params)).rejects.toThrow('세션 저장');
  expect(fetcher).toHaveBeenCalledTimes(1);
});
