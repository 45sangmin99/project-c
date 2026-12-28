'use client';

import Image from 'next/image';
import {
  ArrowRight,
  ChartNoAxesCombined,
  Check,
  FileCode2,
  FileSpreadsheet,
  MessageSquare,
  Pause,
  Play,
} from 'lucide-react';
import { BUS_EXAMPLE as example } from './bus-example';
import { ResultRadar } from '@/components/report/result-radar';
import { useDemoClock } from './use-demo-clock';
import monitor from './sphinx-monitor.webp';
import styles from './assessment-example.module.css';

export function AssessmentExample() {
  const { ref, tick, playing, select, toggle } = useDemoClock(113, 'loop');
  const result = tick >= 64;
  const answer = '도서관 앞이 평균 70m 더 가까워요.';
  const answerStart = 5;
  const answerEnd = answerStart + answer.length;
  const progress = tick === 0 && !playing ? answerEnd : tick;
  return (
    <figure
      ref={ref}
      aria-label="AI 활용 모의평가와 역량 리포트 예시"
      className={styles.computer}
    >
      <Image
        src={monitor}
        alt=""
        className={styles.monitor}
        preload
        unoptimized
      />
      <Image src={monitor} alt="" className={styles.keyboard} unoptimized />
      <Image src={monitor} alt="" className={styles.mouse} unoptimized />
      <div className={styles.screen}>
        <div className={styles.bar}>
          <button
            type="button"
            aria-pressed={!result}
            onClick={() => select(answerEnd)}
          >
            <MessageSquare /> AI
          </button>
          <ArrowRight />
          <button
            type="button"
            aria-pressed={result}
            onClick={() => select(64)}
          >
            <ChartNoAxesCombined /> 역량 리포트
          </button>
          <button
            type="button"
            aria-label={playing ? '모니터 시연 일시정지' : '모니터 시연 재생'}
            onClick={toggle}
          >
            {playing ? <Pause /> : <Play />}
          </button>
        </div>
        {result ? (
          <div className={styles.results}>
            <ResultRadar scores={example.scores} />
            <dl>
              <div>
                <dt>
                  검증 <strong>{example.scores.검증}점</strong>
                </dt>
                <dd>노선 누락 확인</dd>
              </div>
              <div>
                <dt>
                  설계 <strong>{example.scores.설계}점</strong>
                </dt>
                <dd>노선 조건 명시 필요</dd>
              </div>
            </dl>
          </div>
        ) : (
          <div className={styles.dialogue}>
            <span className={styles.attachment}>
              <FileSpreadsheet /> {example.file}
            </span>
            <div className={styles.user}>
              <b>나</b>
              <p>두 노선이 지나는 곳만 HTML 표로 보여 줘.</p>
            </div>
            <div className={styles.reply}>
              <b>AI</b>
              <div className={styles.artifact}>
                <p>
                  {progress <= answerStart
                    ? '파일을 읽고 있어요…'
                    : answer.slice(0, progress - answerStart)}
                </p>
                <div
                  className={styles.preview}
                  data-ready={progress >= answerEnd}
                >
                  <strong>
                    <FileCode2 />
                    {example.output}
                    {progress >= 50 && (
                      <span>
                        <Check />
                        제출 완료
                      </span>
                    )}
                  </strong>
                  {example.stops.slice(1).map((stop) => (
                    <div key={stop.name}>
                      {stop.name}
                      <i
                        style={{
                          width:
                            (stop.distance / example.stops[2].distance) * 100 +
                            '%',
                        }}
                      />
                      {stop.distance}m
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </figure>
  );
}
