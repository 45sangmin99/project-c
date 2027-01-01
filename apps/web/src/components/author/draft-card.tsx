import { IconCircleX, IconPencil, IconTrash } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { ButtonLink, IconButton } from '../ui/button';
import { Icon } from '../ui/icon';
import { getTitle, type DraftProblem } from './authored-problem';
import { getTopicId } from './missing-fields';

interface DraftCardProps {
  readonly problem: DraftProblem;
  /** 바로 지우지 않고 확인하는 창을 연다. */
  readonly onDelete: () => void;
}

/** 작성 중인 문제. 통과하지 못한 확인이 있으면 무엇을 고칠지 보여 준다. */
export function DraftCard({ problem, onDelete }: DraftCardProps) {
  const { id, content, checks } = problem;
  const title = getTitle(problem);
  const failedChecks = checks.filter(({ status }) => status === 'failed');
  const failure = failedChecks.find((check) => check.failure)?.failure;
  const conditionNumber = failure
    ? content.conditions.findIndex(({ id }) => id === failure.conditionId) + 1
    : 0;
  return (
    <article className="grid grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)_auto] items-center gap-x-8 gap-y-5 rounded-panel border border-line bg-surface px-8 py-6 shadow-(--panel-shadow) max-lg:grid-cols-1 max-lg:justify-items-start max-md:p-5">
      <div>
        <h3 className="title-part">{title}</h3>
        <p className="text-cell mt-1.5 flex items-start gap-[7px]">
          <Icon
            icon={failedChecks.length > 0 ? IconCircleX : IconPencil}
            size={17}
            className={
              failedChecks.length > 0
                ? 'mt-0.5 text-red'
                : 'mt-0.5 text-(--accent-ink)'
            }
          />
          {failedChecks.length > 0
            ? `작성 중. 확인 ${checks.length}개 중 ${failedChecks.length}개를 통과하지 못했습니다.`
            : `작성 중. ${problem.savedAt}에 저장했습니다.`}
        </p>
      </div>
      <dl>
        {failure?.exchange && (
          <>
            <Exchange name="확인 질문">“{failure.exchange.question}”</Exchange>
            <Exchange name="고객의 답">
              <strong className="font-[660]">
                “{failure.exchange.actual}”
              </strong>
            </Exchange>
          </>
        )}
        {failure && (
          <Exchange name="고칠 것">
            <span className="text-cell text-body">{failure.reason}</span>
          </Exchange>
        )}
      </dl>
      <div className="flex items-center gap-2 max-lg:flex-row-reverse">
        <IconButton label={`${title} 삭제`} onClick={onDelete}>
          <Icon icon={IconTrash} />
        </IconButton>
        {failure ? (
          <ButtonLink href={`/author/${id}#${getTopicId(failure.conditionId)}`}>
            조건 {conditionNumber} 고치기
          </ButtonLink>
        ) : (
          <ButtonLink href={`/author/${id}`}>이어서 쓰기</ButtonLink>
        )}
      </div>
    </article>
  );
}

interface ExchangeProps {
  readonly name: string;
  readonly children: ReactNode;
}

function Exchange({ name, children }: ExchangeProps) {
  return (
    <div className="grid grid-cols-[76px_minmax(0,1fr)] gap-x-3.5 gap-y-0.5 py-[5px] max-md:grid-cols-1">
      <dt className="text-cell leading-[1.6]">{name}</dt>
      <dd className="text-ink">{children}</dd>
    </div>
  );
}
