import { Desktop } from './desktop';
import { loadScenario } from './load-scenario';
export const metadata = { title: '게임 어뷰징 조사 도구 · AI 백준' };
export default async function GameOpsPage() {
  return <Desktop scenario={await loadScenario()} />;
}
