import { AttemptStatus, type AttemptState } from '../attempt/attempt-status';
import { ButtonLink } from '../ui/button';
import { ListRow } from '../ui/list-row';

interface ActivityRowProps {
  readonly attemptId: string;
  readonly title: string;
  readonly details: readonly string[];
  readonly state: AttemptState;
}

export function ActivityRow({
  attemptId,
  title,
  details,
  state,
}: ActivityRowProps) {
  return (
    <ListRow title={title} details={details}>
      <AttemptStatus state={state} />
      {state === 'paused' && (
        <ButtonLink size="small" href={`/attempts/${attemptId}`}>
          이어 하기
        </ButtonLink>
      )}
      {state === 'completed' && (
        <ButtonLink size="small" href={`/reports/${attemptId}`}>
          리포트 보기
        </ButtonLink>
      )}
    </ListRow>
  );
}
