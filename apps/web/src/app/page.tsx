import { Introduction } from './companies';
import { GamePreview } from './game-preview';
import { Business } from './navigation';
import { SymbolIcon } from './symbol';

export const metadata = { title: 'AI 활용 역량평가 연습' };

const QUESTIONS = [
  [
    '어떤 연습을 할 수 있나요?',
    '게임 운영팀에 직접 질문해 조사 과정에서 겪는 어려움을 알아내고, AI와 함께 신고 조사용 웹앱을 만듭니다.',
  ],
  [
    '미리보기와 실전 문제는 어떻게 다른가요?',
    '미리보기에서는 김운영 님에게 질문하고 신고와 이동 기록을 살펴볼 수 있습니다. 실전에서는 120분 동안 웹앱을 만들고 AI와의 협업 과정을 기록합니다. 제출 후에는 자신의 풀이에 관한 질문에 답합니다.',
  ],
  [
    '실제 기업의 기출문제인가요?',
    '게임 어뷰징 조사 도구는 실무 상황을 바탕으로 만든 모의 과제입니다.',
  ],
];

export default function Home() {
  return (
    <div className="landing">
      <a className="skip" href="#intro">
        본문으로 이동
      </a>
      <main>
        <Introduction />
        <GamePreview />
        <section id="guide" className="wrap guide">
          <h2>이용 가이드</h2>
          <div>
            {QUESTIONS.map(([question, answer]) => (
              <details key={question}>
                <summary>
                  {question}
                  <SymbolIcon name="more" />
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <footer>
        <div className="wrap foot">
          <span>AI 활용 역량평가 연습 플랫폼</span>
          <a href="/problems/1024/review">풀이 사례</a>
          <Business />
        </div>
      </footer>
    </div>
  );
}
