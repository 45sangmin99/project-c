import { renderReplay } from '@/components/solver/replay/render';
import { landingScores } from '@/components/solver/replay/landing';
import { catalog, resolveReplay } from '@/lib/server/replays/catalog';
import problem from '../../../../../public/problems/musinsa/manifest.json';

export async function GET() {
  const item = catalog.find((entry) => entry.id === 'M12')!;
  const source = await resolveReplay(item);
  const trees: typeof source.trees = {};
  const blobs: typeof source.blobs = {};
  // 같은 파일이라도 각 대화에서 확인한 줄 주변만 전달한다.
  const steps = source.steps.map((step) => {
    const { sha, path } = step.evidence;
    const lines = source.blobs[source.trees[sha][path]].split('\n');
    const start = Math.max(0, step.line - (step.id === 'turn-12' ? 6 : 10));
    const file = path.split('/').at(-1)!;
    trees[step.id] = { [file]: step.id };
    blobs[step.id] = lines.slice(start, step.line + 2).join('\n');
    return {
      ...step,
      line: step.line - start,
      evidence: { sha: step.id, path: file },
    };
  });
  return renderReplay({
    steps,
    trees,
    blobs,
    icon: source.icon,
    score: source.score,
    maximum: source.maximum,
    problem,
    embedded: true,
    timeline: true,
    landingScores: landingScores(steps, source.score),
  });
}
