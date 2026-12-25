import { REQUEST as request, REVISION as revision } from './prompts';
import { loadScenario } from '../load-scenario';
import { respondToRequest } from '../scenario';
import { Replay } from './replay';
export const metadata = { title: '게임 어뷰징 조사 도구 · 풀이 사례' };
export default async function Review() {
  const scenario = await loadScenario();
  const first = respondToRequest({ question: request, source: '', scenario });
  const next = respondToRequest({
    question: revision,
    source: first.source ?? '',
    scenario,
  });
  return (
    <div className="practice-page">
      <Replay
        request={request}
        revision={revision}
        before={first.source ?? ''}
        after={next.source ?? ''}
      />
    </div>
  );
}
