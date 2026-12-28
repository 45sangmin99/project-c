import { IconRotate, IconTrash } from '@tabler/icons-react';
import { ButtonLink, IconButton } from '../ui/button';
import { Chip } from '../ui/chip';
import { Icon } from '../ui/icon';
import {
  countPlaces,
  getTitle,
  type ReturnedProblem,
} from './authored-problem';
import { ReviewNotes } from './review-notes';

interface ReturnedCardProps {
  readonly problem: ReturnedProblem;
  /** 바로 지우지 않고 확인하는 창을 연다. */
  readonly onDelete: () => void;
}

/** 운영자가 고칠 곳을 표시해 돌려보낸 문제 */
export function ReturnedCard({ problem, onDelete }: ReturnedCardProps) {
  const { id, returnedAt, notes } = problem;
  const title = getTitle(problem);
  return (
    <article className="rounded-panel bg-(--sand) p-8 [--line:var(--divider)] max-md:p-5">
      <div className="mb-[22px] flex flex-wrap items-center gap-x-3.5 gap-y-2">
        <h3 className="title-page max-md:title-dialog">{title}</h3>
        <Chip icon={IconRotate} tone="warning">
          돌려받음
        </Chip>
        <p className="text-cell ms-auto text-muted max-md:ms-0">
          {returnedAt}에 운영자가 {countPlaces(notes.length)}을 고쳐 달라고
          했습니다.
        </p>
      </div>
      <ReviewNotes notes={notes} />
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3.5 border-t border-line pt-[22px]">
        <p className="text-cell leading-[1.65]">
          고친 뒤 자동 확인을 통과하면 공개를 다시 신청할 수 있습니다.
        </p>
        <div className="flex items-center gap-2 max-md:flex-row-reverse">
          <IconButton label={`${title} 삭제`} onClick={onDelete}>
            <Icon icon={IconTrash} />
          </IconButton>
          <ButtonLink href={`/author/${id}`} size="large">
            고치러 가기
          </ButtonLink>
        </div>
      </div>
    </article>
  );
}
