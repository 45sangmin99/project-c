import { ArrowLeft } from 'lucide-react';
import { Analysis } from './analysis';
import styles from './analysis.module.css';

export const metadata = { title: '게임 어뷰징 조사 도구 · 모의 평가 결과' };

export default function AnalysisPage() {
  return (
    <div className="practice-page">
      <main className={'wrap ' + styles.page}>
        <a className={styles.back} href="/problems">
          <ArrowLeft size={16} /> 연습 문제
        </a>
        <Analysis />
      </main>
    </div>
  );
}
