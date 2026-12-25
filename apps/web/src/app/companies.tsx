import Image from 'next/image';
import crowd from './standing-still.png';
import styles from './opening.module.css';

// 로고마다 글자와 심벌의 비율이 달라 화면에서 비슷한 무게로 보이도록 너비를 조정한다.
// 출처는 docs/ai-assessment-references.md에 정리한다.
const COMPANIES = [
  { name: '넥슨', mark: 'nexon.svg', width: '64%' },
  { name: '기아', mark: 'kia.svg', width: '54%' },
  { name: 'SK하이닉스', mark: 'hynix.svg', width: '57%' },
  { name: '크래프톤', mark: 'krafton.svg', width: '34%' },
  { name: 'LG CNS', mark: 'lg.svg', width: '67%' },
  { name: '당근마켓', mark: 'daangn.svg', width: '61%' },
  { name: '두산', mark: 'doosan.svg', width: '70%' },
  { name: 'HD현대', mark: 'hd.svg', width: '51%' },
  { name: '원익그룹', mark: 'wonik.svg', width: '65%' },
  { name: 'CJ올리브네트웍스', mark: 'cj.svg', width: '80%' },
  { name: '포스코DX', mark: 'posco.svg', width: '50%' },
  { name: '신한은행', mark: 'shinhan.png', width: '68%' },
  { name: 'OK금융그룹', mark: 'ok.png', width: '71%' },
];

export function Introduction() {
  return (
    <section className={styles.opening} aria-labelledby="intro">
      <div className={styles.scene}>
        <div
          className={styles.marks}
          role="group"
          aria-label="채용 과정에서 AI 활용 경험이나 역량을 확인하는 기업"
        >
          {COMPANIES.map(({ name, mark, width }) => (
            <img
              key={name}
              alt={name}
              src={'/marks/' + mark}
              style={{ width }}
            />
          ))}
        </div>
        <div className={styles.crowd}>
          <Image
            src={crowd}
            alt=""
            fill
            preload
            sizes="(max-width: 1080px) 1080px, 100vw"
          />
        </div>
      </div>
      <div className={styles.lead}>
        <h1 id="intro">
          내 AI 활용 역량은
          <br />
          지금 <em>어디쯤일까?</em>
        </h1>
        <a className="btn primary" href="/problems">
          AI 역량평가 연습하기
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M4 12h15m-6-6 6 6-6 6"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </a>
      </div>
    </section>
  );
}
