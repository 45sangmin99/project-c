import { IconAlertTriangle } from '@tabler/icons-react';
import { Icon } from '../../ui/icon';
import type { Notice } from './notice';

interface NoticeListProps {
  readonly notices: readonly Notice[];
}

/** 시험 중에 풀이가 아닌 화면을 열었을 때 구석에 잠깐 뜨는 알림. 아래의 버튼을 누를 수 있도록 눌러지지 않게 둔다. */
export function NoticeList({ notices }: NoticeListProps) {
  return (
    <div role="status" className="grid justify-items-end gap-2">
      {notices.map(({ id, message }) => (
        <p
          key={id}
          className="text-cell flex max-w-[340px] items-start gap-2 rounded-panel border border-line bg-retry-bg px-3.5 py-2.5 text-ink shadow-toast"
        >
          <Icon
            icon={IconAlertTriangle}
            className="mt-0.5 shrink-0 text-retry-ink"
          />
          {message}
        </p>
      ))}
    </div>
  );
}
