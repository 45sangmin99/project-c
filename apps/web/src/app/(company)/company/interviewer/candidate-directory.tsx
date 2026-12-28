'use client';

import { IconSparkles } from '@tabler/icons-react';
import { useState } from 'react';
import { ResultRadar, REFERENCE_SCORE } from '@/components/report/result-radar';
import { SKILLS } from '@/components/report/skills';
import { Button } from '@/components/ui/button';
import { Select, TextInput } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icon';
import { EmptyState } from '@/components/ui/layout';
import { joinClassNames } from '@/lib/class-names';
import { candidates, describeSkill } from './sample-candidates';

export function CandidateDirectory() {
  const [query, setQuery] = useState('');
  const [strength, setStrength] = useState('');
  const [order, setOrder] = useState('default');

  const term = query.trim().replace(/^#/, '').trim();
  const matches = candidates.filter(
    (candidate) =>
      (strength === '' || candidate.strength === strength) &&
      (candidate.name.includes(term) || candidate.id.includes(term)),
  );
  if (order === 'name') {
    matches.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  }

  function reset() {
    setQuery('');
    setStrength('');
    setOrder('default');
  }

  return (
    <section aria-label="지원자별 평가">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <h2 className="title-list" aria-live="polite">
          지원자 <span className="text-blue-hover">{matches.length}</span>
        </h2>
        <div className="grid w-full max-w-[560px] grid-cols-[1fr_140px_124px] gap-2 max-md:max-w-none max-md:grid-cols-2">
          <div className="min-w-0 max-md:col-span-2">
            <TextInput
              aria-label="지원자 이름 또는 번호 검색"
              type="search"
              placeholder="지원자 이름 또는 번호 검색"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <Select
            aria-label="대표 강점"
            value={strength}
            onChange={(event) => setStrength(event.target.value)}
          >
            <option value="">전체 강점</option>
            {SKILLS.map((skill) => (
              <option key={skill}>{skill}</option>
            ))}
          </Select>
          <Select
            aria-label="정렬 순서"
            value={order}
            onChange={(event) => setOrder(event.target.value)}
          >
            <option value="default">기본 순서</option>
            <option value="name">이름순</option>
          </Select>
        </div>
      </div>
      {matches.length === 0 ? (
        <EmptyState
          title="조건에 맞는 지원자가 없어요."
          description="지원자 이름이나 번호, 강점 필터를 확인해 주세요."
          action={<Button onClick={reset}>필터 초기화</Button>}
        />
      ) : (
        <div className="grid gap-5">
          {matches.map((candidate) => (
            <CandidateCard key={candidate.id} candidate={candidate} />
          ))}
        </div>
      )}
    </section>
  );
}

interface CandidateCardProps {
  readonly candidate: (typeof candidates)[number];
}

function CandidateCard({ candidate }: CandidateCardProps) {
  const { id, name, scores, approach, strength, weakness } = candidate;
  return (
    <article
      aria-labelledby={`candidate-${id}`}
      className="grid grid-cols-[300px_minmax(0,1fr)] gap-7 rounded-panel border border-line bg-surface p-7 max-lg:grid-cols-[minmax(248px,36%)_minmax(0,1fr)] max-lg:gap-5 max-lg:p-5 max-md:grid-cols-1"
    >
      <div className="border-r border-line pr-7 max-lg:pr-5 max-md:border-r-0 max-md:border-b max-md:pr-0 max-md:pb-5">
        <div className="mb-4 flex items-center gap-2.5">
          <span
            className="grid size-9 place-items-center rounded-round bg-pass-bg font-semibold text-pass-ink"
            aria-hidden="true"
          >
            {name[0]}
          </span>
          <h3 id={`candidate-${id}`} className="title-section">
            {name}
          </h3>
          <span className="text-caption text-muted">#{id}</span>
        </div>
        <ResultRadar scores={scores} />
        <dl className="mt-5 grid grid-cols-2 divide-x divide-line border-t border-line pt-4 text-center">
          <div>
            <dt className="text-caption inline-block rounded-round bg-pass-bg px-2.5 py-1 font-semibold text-pass-ink">
              강점
            </dt>
            <dd className="label-field mt-1.5">{strength}</dd>
          </div>
          <div>
            <dt className="text-caption inline-block rounded-round bg-retry-bg px-2.5 py-1 font-semibold text-improve">
              약점
            </dt>
            <dd className="label-field mt-1.5">{weakness}</dd>
          </div>
        </dl>
      </div>
      <div>
        <h4 className="label-field m-0 flex items-center gap-2 text-ink">
          <Icon icon={IconSparkles} size={17} className="text-green" />
          풀이 방식
        </h4>
        <p className="mt-2 mb-4 leading-[1.7]">{approach}</p>
        <dl className="grid grid-cols-2 gap-3 max-lg:grid-cols-1">
          {SKILLS.map((skill) => {
            const score = scores[skill];
            const below = score < REFERENCE_SCORE;
            return (
              <div
                key={skill}
                className={joinClassNames(
                  'grid grid-cols-[1fr_auto] content-start items-baseline gap-x-2 gap-y-1 rounded-control border px-4 py-3',
                  below ? 'border-(--retry-border) bg-retry-bg' : 'border-line',
                )}
              >
                <dt className="label-field text-ink">{skill}</dt>
                <dd className="text-caption text-muted">
                  <strong
                    className={joinClassNames(
                      'mr-1 text-[1.25rem] tabular-nums',
                      below ? 'text-improve' : 'text-ink',
                    )}
                  >
                    {score}
                  </strong>
                  / 100
                </dd>
                <dd className="text-cell col-span-2 leading-[1.65]">
                  {describeSkill(skill, score)}
                </dd>
              </div>
            );
          })}
        </dl>
      </div>
    </article>
  );
}
