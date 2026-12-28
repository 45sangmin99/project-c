'use client';

import { useId, useState } from 'react';
import {
  changeWeight,
  SKILLS,
  type Skill,
  type SkillWeights,
} from '../report/skills';

/** 점수를 매길 때 보는 기록 */
const EVIDENCE: Readonly<Record<Skill, string>> = {
  설계: 'AI 도구에 보낸 작업 요청',
  결과물: '제출한 앱의 실행 결과와 코드',
  '리소스 활용': '자료를 읽은 기록과 도구 실행 기록',
  이해도: '제출 후 질문에 쓴 답',
  검증: '테스트와 앱을 실행한 기록',
  소통: '고객과 나눈 대화',
};

/** 막대가 이보다 좁으면 수가 잘리므로 적지 않는다. */
const MIN_LABELED_WEIGHT = 5;

interface WeightSlidersProps {
  readonly weights: SkillWeights;
  readonly onChange: (weights: SkillWeights) => void;
}

/** 하나를 바꾸면 합계가 100%가 되도록 나머지를 맞춘다. */
export function WeightSliders({ weights, onChange }: WeightSlidersProps) {
  const id = useId();
  /** 지금 움직이는 역량과 움직이기 전의 비중. 끝까지 밀었다가 되돌려도 나머지의 비율이 남는다. */
  const [start, setStart] = useState<{
    readonly skill: Skill;
    readonly weights: SkillWeights;
  } | null>(null);

  function moveSlider(skill: Skill, value: number): void {
    const base = start?.skill === skill ? start.weights : weights;
    setStart({ skill, weights: base });
    onChange(changeWeight(base, skill, value));
  }

  return (
    <section aria-labelledby={`${id}-title`}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        <div className="max-w-[720px]">
          <h2 id={`${id}-title`} className="title-page">
            평가 비중
          </h2>
          <p className="mt-[5px] leading-[1.65]">
            비중은 총점을 낼 때만 씁니다. 비중을 바꿔도 역량별 점수는
            그대로입니다. 하나를 바꾸면 나머지는 지금 비율대로 맞춥니다.
          </p>
        </div>
        <strong className="title-part whitespace-nowrap text-ink">
          합계 100%
        </strong>
      </div>
      <div aria-hidden="true" className="flex gap-1">
        {SKILLS.filter((skill) => weights[skill] > 0).map((skill) => (
          <div
            key={skill}
            className="flex h-[92px] min-w-0 basis-0 flex-col justify-center overflow-hidden border-t-3 border-blue bg-(--type-on-bg) whitespace-nowrap text-ink max-md:h-15"
            style={{ flexGrow: weights[skill] }}
          >
            <span className="truncate ps-4 text-[0.875rem] font-[620] max-md:hidden">
              {skill}
            </span>
            {weights[skill] >= MIN_LABELED_WEIGHT && (
              <strong className="ps-4 text-[1.625rem] leading-tight font-[760] tracking-[-0.035em] tabular-nums max-md:ps-1.5 max-md:text-[0.9375rem]">
                {weights[skill]}
                <span className="text-[0.62em] font-semibold">%</span>
              </strong>
            )}
          </div>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-x-14 max-lg:grid-cols-1">
        {SKILLS.map((skill, index) => {
          const sliderId = `${id}-${index}`;
          return (
            <div
              key={skill}
              className="grid min-h-[66px] grid-cols-[210px_minmax(0,1fr)_46px] items-center gap-x-[18px] gap-y-1 border-b border-line-row py-2 max-md:grid-cols-[minmax(0,1fr)_46px] max-md:py-3"
            >
              <div>
                <label
                  htmlFor={sliderId}
                  className="label-field block text-ink"
                >
                  {skill}
                </label>
                <span
                  id={`${sliderId}-evidence`}
                  className="text-caption text-muted"
                >
                  {EVIDENCE[skill]}
                </span>
              </div>
              <input
                id={sliderId}
                type="range"
                min={0}
                max={100}
                value={weights[skill]}
                aria-valuetext={`${weights[skill]}%`}
                aria-describedby={`${sliderId}-evidence`}
                className="m-0 w-full cursor-pointer accent-blue max-md:col-span-full max-md:row-start-2"
                onChange={(event) =>
                  moveSlider(skill, event.target.valueAsNumber)
                }
              />
              <output
                htmlFor={sliderId}
                className="text-end font-bold text-ink tabular-nums"
              >
                {weights[skill]}%
              </output>
            </div>
          );
        })}
      </div>
    </section>
  );
}
