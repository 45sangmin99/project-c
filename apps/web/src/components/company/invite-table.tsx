import { IconCopy } from '@tabler/icons-react';
import { AttemptStatus, type AttemptState } from '../attempt/attempt-status';
import { Button, ButtonLink } from '../ui/button';
import { DataTable } from '../ui/data-table';
import { Icon } from '../ui/icon';

export interface Invite {
  readonly id: string;
  readonly applicant: string;
  readonly state: AttemptState;
  readonly deadline: string;
}

interface InviteTableProps {
  readonly invites: readonly Invite[];
  readonly onCopyLink: (inviteId: string) => void;
}

export function InviteTable({ invites, onCopyLink }: InviteTableProps) {
  return (
    <DataTable caption="응시 링크">
      <thead>
        <tr>
          <th scope="col">지원자</th>
          <th scope="col">상태</th>
          <th scope="col">마감</th>
          <th scope="col">응시 링크</th>
        </tr>
      </thead>
      <tbody>
        {invites.map((invite) => (
          <tr key={invite.id}>
            <td>
              <strong>{invite.applicant}</strong>
            </td>
            <td>
              <AttemptStatus state={invite.state} />
            </td>
            <td>{invite.deadline}</td>
            <td>
              <InviteLink invite={invite} onCopyLink={onCopyLink} />
            </td>
          </tr>
        ))}
      </tbody>
    </DataTable>
  );
}

interface InviteLinkProps {
  readonly invite: Invite;
  readonly onCopyLink: (inviteId: string) => void;
}

/** 링크는 한 번만 쓸 수 있어서 응시를 시작하면 복사 버튼을 없앤다. */
function InviteLink({ invite, onCopyLink }: InviteLinkProps) {
  if (invite.state === 'not-started') {
    return (
      <Button size="small" onClick={() => onCopyLink(invite.id)}>
        <Icon icon={IconCopy} size={15} />
        링크 복사
      </Button>
    );
  }
  if (invite.state === 'completed') {
    return (
      <ButtonLink size="small" href={`/reports/${invite.id}`}>
        결과 보기
      </ButtonLink>
    );
  }
  return '사용한 링크';
}
