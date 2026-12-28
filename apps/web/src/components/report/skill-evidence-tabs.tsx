'use client';

import { IconArrowDown } from '@tabler/icons-react';
import { useState } from 'react';
import { Icon } from '../ui/icon';
import { Tabs } from '../ui/tabs';
import { createRecordHref } from './evidence-timeline';
import type { SkillEvidence } from './score-evidence';
import { SKILLS, type Skill, type SkillScores } from './skills';

interface SkillEvidenceTabsProps {
  readonly scores: SkillScores;
  /** 인용할 기록이 없어 판단할 수 없는 역량은 null이다. */
  readonly evidences: Readonly<Record<Skill, SkillEvidence | null>>;
  readonly initialSkill: Skill;
}

/** 역량을 고르면 점수를 준 이유, 근거 기록, 세부 항목을 함께 보여 준다. */
export function SkillEvidenceTabs({
  scores,
  evidences,
  initialSkill,
}: SkillEvidenceTabsProps) {
  const [skill, setSkill] = useState(initialSkill);
  const evidence = evidences[skill];
  return (
    <>
      <Tabs
        label="근거를 볼 역량"
        options={SKILLS.map((value) => ({
          value,
          label: value,
          count: scores[value],
        }))}
        value={skill}
        onChange={setSkill}
      />
      <div className="mt-7" aria-live="polite">
        {evidence ? (
          <Evidence evidence={evidence} />
        ) : (
          <p>이 역량을 판단할 기록이 없습니다.</p>
        )}
      </div>
    </>
  );
}

interface EvidenceProps {
  readonly evidence: SkillEvidence;
}

function Evidence({ evidence }: EvidenceProps) {
  const { summary, explanation, record, criteria } = evidence;
  return (
    <div className="grid grid-cols-[minmax(0,1.18fr)_minmax(0,1fr)] gap-x-13 gap-y-[30px] max-lg:grid-cols-1">
      <div>
        <h3 className="title-section">{summary}</h3>
        <p className="text-reading mt-2">{explanation}</p>
        <a
          href={createRecordHref(record.id)}
          className="mt-[18px] grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-control bg-blue-bg px-4 py-3.5 text-(--quote-ink) hover:bg-blue-bg-hover"
        >
          <span>
            <span className="text-caption block text-body">
              {record.time} {record.kind}
            </span>
            <span className="leading-[1.6] font-semibold">{record.text}</span>
          </span>
          <span className="text-caption inline-flex items-center gap-1 font-medium whitespace-nowrap">
            기록 보기
            <Icon icon={IconArrowDown} size={15} />
          </span>
        </a>
      </div>
      <div>
        <h3 className="title-sub">세부 항목 점수</h3>
        <ul className="mt-4 grid gap-5">
          {criteria.map(({ name, points, maxPoints }) => (
            <li key={name}>
              <div className="mb-2 flex items-baseline justify-between gap-3">
                <span className="font-medium text-ink">{name}</span>
                <span className="text-cell tabular-nums">
                  <strong className="font-bold text-ink">{points}</strong> /{' '}
                  {maxPoints}
                </span>
              </div>
              <progress value={points} max={maxPoints} aria-hidden="true" />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
