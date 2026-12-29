import { designApplication } from './design-application';
import { designJobId } from './assessment-session';
import { sampleApplication, type Application } from './application';
import type { HiringData } from '@project-c/contracts';
type Person = HiringData['people'][number];
const last = '김이박최정강조윤장임한오서신권황안송전고문손유홍';
const first = '지민서현준수유진예은우하윤도재연시다주혜성태승영선건정원채동';
const end = '윤준빈원현우호영민진연율아은수희혁림경훈영주성정인환솔린혁은';
export const sampleExam = '00000000-0000-4000-8000-000000000001';
// 시연 데이터는 브라우저에서만 생성한다. 지원자 정보는 점수 계산에 쓰지 않는다.
export function sampleScreening(jobId: string, original: Person[]) {
  let seed = 4387;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const generated: Person[] = Array.from({ length: 4165 }, (_, i) => {
    const n = i * 7919;
    return {
      id: 'screen-' + (10001 + i),
      name:
        last[n % last.length] +
        first[Math.floor(n / last.length) % first.length] +
        end[Math.floor(n / last.length / first.length) % end.length],
      email: '',
      jobId,
      stage: '서류',
      revision: 0,
      inviteId: null,
    };
  });
  const scores = new Map<string, number>();
  const profiles = new Map<string, Application>();
  for (const p of [
    ...generated,
    ...original.filter(
      (p) => p.jobId === jobId && p.stage === '서류' && !p.inviteId && !p.email,
    ),
  ]) {
    const draws = [random(), random(), random(), random()];
    if (p.id.startsWith('screen-')) {
      const profile = sampleApplication(profiles.size, draws);
      profiles.set(p.id, profile);
      scores.set(p.id, profile.total);
    } else {
      // 기존 시연 레코드에는 생성한 지원서 내용을 연결하지 않는다.
      const value = 70 + (draws.reduce((a, b) => a + b, 0) - 2) * 24;
      scores.set(
        p.id,
        Math.round(
          value > 85 ? 85 + 15 * (1 - Math.exp(-(value - 85) / 15)) : value,
        ),
      );
    }
  }
  // 개발자 공채의 기존 시연 지원자 중 39명만 평가에 초대된 상태로 시작한다.
  const invited = [...generated]
    .sort((a, b) => (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0))
    .slice(0, 39);
  for (const person of invited) person.stage = 'AI 평가';
  const designers = Array.from({ length: 1280 }, (_, i) => {
    const id = 'design-' + (20001 + i);
    const profile = designApplication(i, [
      random(),
      random(),
      random(),
      random(),
    ]);
    profiles.set(id, profile);
    scores.set(id, profile.total);
    const n = (i + generated.length) * 7919;
    return {
      id,
      jobId: designJobId,
      stage: '서류',
      email: '',
      revision: 0,
      inviteId: null,
      name:
        last[n % last.length] +
        first[Math.floor(n / last.length) % first.length] +
        end[Math.floor(n / last.length / first.length) % end.length],
    };
  });
  return { generated: [...generated, ...designers], scores, profiles };
}
