import { LegacySolveRoute } from './legacy-solve-route';
import { Bank } from './bank';
export const metadata = { title: '연습 문제' };
export default function Problems() {
  return (
    <div className="practice-page">
      <LegacySolveRoute />
      <Bank />
    </div>
  );
}
