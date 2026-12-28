import { IconCheck } from '@tabler/icons-react';
import { SKILLS, type Skill } from '../report/skills';
import { Icon } from '../ui/icon';
import { countDone, type GradingDraft, type SkillWork } from './grading';

interface GradingSkillTabsProps {
  readonly works: Readonly<Record<Skill, SkillWork>>;
  readonly draft: GradingDraft;
  readonly value: Skill;
  readonly onChange: (skill: Skill) => void;
}

/** 스크롤해도 남아 있어 역량마다 몇 개를 채웠는지 계속 볼 수 있다. */
export function GradingSkillTabs({
  works,
  draft,
  value,
  onChange,
}: GradingSkillTabsProps) {
  return (
    <div className="sticky top-0 z-(--z-menu) border-y border-line bg-surface">
      <div
        role="group"
        aria-label="채점할 역량"
        className="container grid grid-cols-6 max-md:grid-cols-3"
      >
        {SKILLS.map((skill) => {
          const { criteria } = works[skill];
          const doneCount = countDone(criteria, draft);
          return (
            <button
              key={skill}
              type="button"
              aria-pressed={skill === value}
              className="flex items-center justify-center gap-x-2 border-b-2 border-transparent px-1 pt-3.5 pb-3 leading-6 font-medium whitespace-nowrap hover:text-ink focus-visible:-outline-offset-3 aria-pressed:border-blue aria-pressed:font-bold aria-pressed:text-blue-hover max-lg:flex-col max-lg:py-1.5 max-md:text-[0.875rem] max-md:leading-[21px]"
              onClick={() => onChange(skill)}
            >
              {skill}
              {doneCount === criteria.length ? (
                <span className="text-caption inline-flex items-center gap-[3px] font-semibold text-pass-ink">
                  <Icon icon={IconCheck} size={15} />
                  완료
                </span>
              ) : (
                <span className="text-caption tabular-nums">
                  {criteria.length}개 중 {doneCount}개
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
