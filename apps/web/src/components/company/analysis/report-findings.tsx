import type { Assessment } from '@project-c/contracts';
import {
  IconAlertTriangle,
  IconCircleCheck,
  IconCircleMinus,
  IconClock,
  IconMinus,
} from '@tabler/icons-react';
import { useState } from 'react';
import { TextButton } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Select } from '@/components/ui/fields';
import type { ScoredCriterion } from '../assessment/scoring';
import {
  analyzeExpectation,
  linkedTraces,
  prepareInterview,
  selectFindings,
} from './analysis';
import { EvidenceLinks, type TraceContext } from './trace-panel';

interface FindingsProps extends TraceContext {
  readonly assessment: Assessment;
  readonly items: readonly ScoredCriterion[];
}

type Alignment = ReturnType<typeof analyzeExpectation>['label'];
const BADGES = {
  부합: { tone: 'done', icon: IconCircleCheck },
  '부분 부합': { tone: 'warning', icon: IconCircleMinus },
  미부합: { tone: 'failed', icon: IconAlertTriangle },
  '판정 보류': { tone: 'neutral', icon: IconClock },
  '해당 없음': { tone: 'neutral', icon: IconMinus },
} as const;

function AlignmentBadge({ label }: { readonly label: Alignment }) {
  return <Chip {...BADGES[label]}>{label}</Chip>;
}

interface ProfileProps extends FindingsProps {
  readonly openGuide: (item: ScoredCriterion) => void;
}

export function Profile({
  assessment,
  items,
  openGuide,
  ...context
}: ProfileProps) {
  const { strength, gap, followUp } = selectFindings(
    items,
    assessment.focusSkills,
  );
  const { traces } = context.attempt;
  return (
    <div className="grid gap-8">
      <section>
        <h2 className="title-section">인재상 부합도</h2>
        <p className="text-body text-reading mt-2">
          {assessment.idealCandidate}
        </p>
        <div className="border-line divide-line-row mt-4 divide-y border-y">
          {assessment.expectations.map((expectation) => {
            const alignment = analyzeExpectation(expectation, items);
            const related = linkedTraces(traces, alignment.items);
            return (
              <div
                key={expectation.id}
                className="grid items-start gap-2 py-4 md:grid-cols-[minmax(0,1fr)_auto] md:gap-x-6"
              >
                <h3 className="label-field">{expectation.description}</h3>
                <div>
                  <AlignmentBadge label={alignment.label} />
                </div>
                <div className="md:col-span-2">
                  <EvidenceLinks traces={related} {...context} />
                </div>
              </div>
            );
          })}
          {!assessment.expectations.length && (
            <p className="text-cell text-muted py-4">
              등록된 기대 행동이 없습니다.
            </p>
          )}
        </div>
        <p className="text-caption text-muted mt-2">
          연결된 평가 항목이 모두 기준을 충족하면 부합으로 표시합니다. 미확정
          항목이 있으면 판단을 보류합니다.
        </p>
      </section>
      <section>
        <h2 className="title-section">핵심 장면</h2>
        <dl className="mt-4 grid gap-5 md:grid-cols-[auto_minmax(0,1fr)]">
          {(['강점', '보완점'] as const).map((label) => {
            const item = label === '강점' ? strength : gap;
            const related = item ? linkedTraces(traces, [item]) : [];
            return (
              <div key={label} className="grid gap-2 md:contents">
                <dt className="label-field">{label}</dt>
                <dd>
                  {item ? (
                    <div className="grid gap-1">
                      <strong className="label-field">
                        {assessment.problems.length > 1 &&
                          item.problem.title + ' · '}
                        {item.criterion.name}
                      </strong>
                      <p className="text-cell whitespace-pre-line">
                        {item.result.reasoning}
                      </p>
                      <EvidenceLinks traces={related} {...context} />
                    </div>
                  ) : (
                    <p className="text-muted">
                      확정된 판정에서 해당하는 항목이 없습니다.
                    </p>
                  )}
                </dd>
              </div>
            );
          })}
          <div className="grid gap-2 md:contents">
            <dt className="label-field">면접 시 추가 확인</dt>
            <dd>
              {followUp ? (
                <>
                  <p className="text-cell mb-1">
                    {assessment.problems.length > 1 &&
                      followUp.problem.title + ' · '}
                    {followUp.criterion.description}
                  </p>
                  <TextButton onClick={() => openGuide(followUp)}>
                    추천 질문과 평가 가이드 보기
                  </TextButton>
                </>
              ) : (
                '추가 확인 항목이 없습니다.'
              )}
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}

interface GuideProps extends FindingsProps {
  readonly initialId?: string;
}

export function InterviewGuide({
  items,
  assessment,
  initialId,
  ...context
}: GuideProps) {
  const available = items.filter(
    ({ result }) => result.rate !== 'not-applicable',
  );
  const { followUp } = selectFindings(available, assessment.focusSkills);
  const [selected, setSelected] = useState(initialId ?? followUp?.criterion.id);
  const item =
    available.find((entry) => entry.criterion.id === selected) ?? available[0];
  if (!item) {
    return <p>면접 질문을 만들 수 있는 판정이 없습니다.</p>;
  }
  const traces = linkedTraces(context.attempt.traces, [item]);
  const guide = prepareInterview(item, traces);
  return (
    <section className="grid gap-5">
      <div className="grid gap-3">
        <h2 className="title-section">면접 가이드</h2>
        <Select
          aria-label="면접에서 확인할 평가 항목"
          value={item.criterion.id}
          onChange={(event) => setSelected(event.target.value)}
        >
          {available.map(({ criterion, problem }) => (
            <option key={criterion.id} value={criterion.id}>
              {assessment.problems.length > 1 ? `${problem.title} · ` : ''}
              {criterion.skill} · {criterion.name}
            </option>
          ))}
        </Select>
      </div>
      <div>
        <h3 className="title-sub">추가 확인 사항</h3>
        <p className="text-reading mt-1">{item.criterion.description}</p>
      </div>
      <div className="bg-blue-bg rounded-panel p-5">
        <h3 className="label-field text-blue-hover">추천 면접 질문</h3>
        <blockquote className="text-reading text-ink mt-2">
          {guide.question}
        </blockquote>
      </div>
      <div>
        <h3 className="title-sub">질문 생성 근거</h3>
        <p className="text-reading mt-1 mb-2 whitespace-pre-line">
          {guide.reasoning}
        </p>
        <EvidenceLinks traces={traces} {...context} />
      </div>
      <div>
        <h3 className="title-sub">답변 평가 가이드</h3>
        <p className="text-reading mt-1">{guide.guide}</p>
        <p className="text-cell text-muted mt-2">
          본인의 판단과 AI 제안을 구분하고, 가정이 달라질 때 어떤 근거로 결론을
          바꿀지 확인하세요.
        </p>
      </div>
    </section>
  );
}
