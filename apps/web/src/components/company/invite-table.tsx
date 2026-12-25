import { IconLink, IconX } from '@tabler/icons-react';
import { IconButton } from '../ui/button';
import { DataTable } from '../ui/data-table';
import { Icon } from '../ui/icon';
import { formatMonthDay } from './exam-dates';

interface InviteTableProps {
  readonly names: readonly string[];
  /** YYYY-MM-DD. 아직 정하지 않았으면 null이다. */
  readonly endsOn: string | null;
  readonly onRemove: (name: string) => void;
}

/** 시험을 만들면 링크를 받을 지원자. 발급한 링크는 시험 목록에서 복사한다. */
export function InviteTable({ names, endsOn, onRemove }: InviteTableProps) {
  return (
    <DataTable caption="응시 링크를 받을 지원자">
      <thead>
        <tr>
          <th scope="col">지원자</th>
          <th scope="col" className="max-md:hidden">
            응시 링크
          </th>
          <th scope="col">마감</th>
          <th scope="col">
            <span className="visually-hidden">할 일</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {names.map((name) => (
          <tr key={name}>
            <td>
              <strong>{name}</strong>
              {/* 좁은 화면에서는 링크 열을 감추고 이름 아래에 보여 준다. */}
              <span className="text-caption md:hidden">
                1회용 링크, 발급 전
              </span>
            </td>
            <td className="max-md:hidden">
              <span className="flex items-center gap-[7px]">
                <Icon icon={IconLink} size={16} className="text-muted" />
                1회용 링크, 발급 전
              </span>
            </td>
            <td>{endsOn ? formatMonthDay(endsOn) : '정하지 않음'}</td>
            <td className="w-[60px]">
              <IconButton label={`${name} 빼기`} onClick={() => onRemove(name)}>
                <Icon icon={IconX} size={17} />
              </IconButton>
            </td>
          </tr>
        ))}
      </tbody>
    </DataTable>
  );
}
