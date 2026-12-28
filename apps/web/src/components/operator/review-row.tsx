import { IconRotate } from '@tabler/icons-react';
import { Button } from '../ui/button';
import { Chip } from '../ui/chip';
import { ListRow } from '../ui/list-row';

interface ReviewRowProps {
  readonly title: string;
  readonly job: string;
  readonly version: number;
  readonly author: string;
  /** 돌려보낸 이유. 아직 검토하지 않았으면 null이다. */
  readonly rejectionReason: string | null;
  readonly onApprove: () => void;
  /** 이유를 받는 창을 연다. */
  readonly onReject: () => void;
}

/** 자동 검증을 통과한 문제만 보여 준다. */
export function ReviewRow({
  title,
  job,
  version,
  author,
  rejectionReason,
  onApprove,
  onReject,
}: ReviewRowProps) {
  const details = [job, `버전 ${version}`, author];
  if (rejectionReason !== null) {
    return (
      <ListRow title={title} details={[...details, `“${rejectionReason}”`]}>
        <Chip icon={IconRotate} tone="warning">
          돌려보냄
        </Chip>
      </ListRow>
    );
  }
  return (
    <ListRow title={title} details={details}>
      <Button size="small" onClick={onReject}>
        돌려보내기
      </Button>
      <Button size="small" variant="primary" onClick={onApprove}>
        승인하기
      </Button>
    </ListRow>
  );
}
