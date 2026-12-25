'use client';

import { useState } from 'react';
import { createRecordHref } from '../report/evidence-timeline';
import { SKILLS, type Skill, type SkillScores } from '../report/skills';
import { Tabs } from '../ui/tabs';
import type { CriterionEvidence } from './applicant-result';
import { CriterionCard } from './criterion-card';

interface CriterionEvidenceTabsProps {
  readonly scores: SkillScores;
  readonly criteria: Readonly<Record<Skill, readonly CriterionEvidence[]>>;
}

/** 역량을 고르면 세부 항목마다 근거 기록과 이유를 보여 준다. */
export function CriterionEvidenceTabs({
  scores,
  criteria,
}: CriterionEvidenceTabsProps) {
  const [skill, setSkill] = useState<Skill>(SKILLS[0]);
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
      <div
        aria-live="polite"
        className="mt-7 grid grid-cols-2 gap-x-13 gap-y-8 max-lg:grid-cols-1"
      >
        {criteria[skill].map((evidence) => (
          <section key={evidence.name}>
            <h3 className="title-sub mb-2.5">{evidence.name}</h3>
            <CriterionCard
              evidence={evidence}
              recordHref={createRecordHref(evidence.recordId)}
            />
          </section>
        ))}
      </div>
    </>
  );
}
