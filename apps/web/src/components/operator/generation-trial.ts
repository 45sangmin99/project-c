import {
  generationDashboard,
  generationDetail,
  type GenerationAction,
  type GenerationDashboard,
} from '@project-c/contracts';
import { z } from 'zod';
import { createGenerationPreview, previewStorage } from './generation-preview';

// 테스트 관리자의 저장소에서는 탭 식별자만 읽는다. 이전 예시 목록은 서버 데이터와 섞지 않는다.
export function trialScope() {
  const key = 'sphinx:operator:generation:trial:v1';
  try {
    const storage = previewStorage();
    if (storage) {
      const saved = z.uuidv4().safeParse(storage.getItem(key));
      if (saved.success) return saved.data;
      const id = crypto.randomUUID();
      storage.setItem(key, id);
      return id;
    }
  } catch {
    // 저장이 차단된 탭에서는 소유권을 유지할 수 없어 서버 요청을 보내지 않는다.
  }
  throw Error('테스트 출제를 사용하려면 브라우저의 세션 저장을 허용해 주세요.');
}

export function trialExample(
  action: Extract<GenerationAction, { action: 'create' }>,
) {
  // 예시는 상세 창을 닫으면 사라진다. 서버와 탭 저장소에는 쓰지 않는다.
  const example = createGenerationPreview();
  example.send(action);
  return generationDetail.parse(example.load(action.key));
}

// 테스트 관리자의 요청은 실제 관리자 API로 우회하지 않는다. 탭 식별자는 URL에 남기지 않는다.
export async function trialRequest(
  scope: string,
  suffix: string,
  action?: GenerationAction,
) {
  const headers = new Headers({ 'x-sphinx-trial': scope });
  if (action) headers.set('Content-Type', 'application/json');
  return fetch('/api/admin/generation-trial' + suffix, {
    headers,
    method: action ? 'POST' : 'GET',
    body: action ? JSON.stringify(action) : undefined,
    redirect: 'error',
    cache: 'no-store',
  });
}

export async function loadTrial(
  params: URLSearchParams,
): Promise<GenerationDashboard> {
  const scope = trialScope();
  const res = await trialRequest(scope, '?' + params.toString()).catch(
    () => null,
  );
  if (res?.status === 401) throw Error('로그인 후 다시 열어 주세요.');
  if (res?.status === 404)
    throw Error(
      '테스트 출제 API를 사용할 수 없어요. 서버 설정과 권한을 확인해 주세요.',
    );
  if (!res?.ok)
    throw Error('서버의 문제 목록을 불러오지 못했어요. 다시 연결해 주세요.');
  const data = generationDashboard.parse(await res.json());
  if (
    !data.health.trialRaon ||
    data.health.preview !== false ||
    !data.catalog ||
    data.sources.length
  )
    throw Error('테스트 출제 설정을 확인해 주세요.');
  return data;
}
