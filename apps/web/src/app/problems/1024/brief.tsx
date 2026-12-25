import type { AppId } from './icons';
import { RESOURCES } from './scenario';

type BriefProps = {
  onFiles: () => void;
  onFile: (file: string) => void;
  onOpen: (id: AppId) => void;
};

export function Brief({ onFiles, onFile, onOpen }: BriefProps) {
  return (
    <article
      style={{
        height: '100%',
        overflow: 'auto',
        padding: 26,
        background: 'white',
        color: '#222',
        lineHeight: 1.6,
      }}
    >
      <h1>게임 어뷰징 조사 도구</h1>
      <button style={{ color: '#06c' }} onClick={() => onOpen('chat')}>
        김운영 · 라이브 운영팀에게 질문하기
      </button>
      <p>
        동부 광산이 열린 지 2주 만에 희귀 광석 가격이 40% 떨어졌습니다. 밤샘
        사냥과 대량 거래 신고도 늘었습니다.
      </p>
      <p>
        밀려드는 신고를 조사할 때 쓸 웹앱을 만들어 주세요. 운영팀과 대화해 어떤
        문제를 어디까지 해결할지 정해 주세요.
      </p>
      <h2>제공 자료</h2>
      {RESOURCES.map(({ name, file }) => (
        <button
          key={file}
          style={{ display: 'block', color: '#06c', marginBlock: 6 }}
          onClick={() => onFile(file)}
        >
          {name} · {file}
        </button>
      ))}
      <button style={{ marginTop: 12 }} onClick={onFiles}>
        폴더 열기
      </button>
    </article>
  );
}
