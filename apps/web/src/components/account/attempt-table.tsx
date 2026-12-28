import { IconTrash } from '@tabler/icons-react';
import { formatDuration } from '@/lib/format-duration';
import { AttemptStatus } from '../attempt/attempt-status';
import { ButtonLink, IconButton } from '../ui/button';
import { DataTable } from '../ui/data-table';
import { Icon } from '../ui/icon';
import { MetaLine } from '../ui/layout';
import type { PracticeAttempt } from './attempt';

interface AttemptTableProps {
  readonly attempts: readonly PracticeAttempt[];
  /** 바로 지우지 않고 확인하는 창을 연다. */
  readonly onDelete: (attempt: PracticeAttempt) => void;
}

export function AttemptTable({ attempts, onDelete }: AttemptTableProps) {
  return (
    <DataTable caption="응시 기록">
      <thead>
        <tr>
          <th scope="col" className="w-full">
            문제
          </th>
          <th scope="col" className="max-md:hidden">
            날짜
          </th>
          <th scope="col" className="max-md:hidden">
            걸린 시간
          </th>
          <th scope="col" className="max-md:hidden">
            상태
          </th>
          <th scope="col" className="max-md:hidden">
            채점 기준
          </th>
          <th scope="col">
            <span className="visually-hidden">할 일</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {attempts.map((attempt) => (
          <AttemptRow
            key={attempt.id}
            attempt={attempt}
            onDelete={() => onDelete(attempt)}
          />
        ))}
      </tbody>
    </DataTable>
  );
}

interface AttemptRowProps {
  readonly attempt: PracticeAttempt;
  readonly onDelete: () => void;
}

function AttemptRow({ attempt, onDelete }: AttemptRowProps) {
  const { id, problemId, title, date, state, result } = attempt;
  const duration = `${formatDuration(attempt.usedMinutes)}${state === 'paused' ? ' 사용' : ''}`;
  return (
    <tr className="hover:bg-row-hover">
      <td>
        <div className="whitespace-normal">
          <span className="label-row text-ink">{title}</span>
          {/* 좁은 화면에서는 가운데 네 열을 감추고 제목 아래에 보여 준다. */}
          <div className="mt-1 md:hidden">
            <MetaLine>
              <span>{date}</span>
              <span>{duration}</span>
              <span>{state === 'paused' ? '일시 중지' : '완료'}</span>
            </MetaLine>
          </div>
        </div>
      </td>
      <td className="max-md:hidden">{date}</td>
      <td className="tabular-nums max-md:hidden">{duration}</td>
      <td className="max-md:hidden">
        <AttemptStatus state={state} />
      </td>
      <td className="max-md:hidden">
        {result ? `버전 ${result.rubricVersion}` : '채점 전'}
      </td>
      <td>
        <div className="flex items-center justify-end gap-2">
          {state === 'paused' ? (
            <ButtonLink size="small" href={`/problems/${problemId}/prepare`}>
              이어 풀기
            </ButtonLink>
          ) : (
            <ButtonLink size="small" href={`/reports/${id}`}>
              리포트
            </ButtonLink>
          )}
          <IconButton label={`${title} 기록 삭제`} onClick={onDelete}>
            <Icon icon={IconTrash} />
          </IconButton>
        </div>
      </td>
    </tr>
  );
}
