'use client';

import { IconAlertTriangle } from '@tabler/icons-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { joinClassNames } from '@/lib/class-names';
import { Icon } from '../../ui/icon';
import { findCoverReason } from '../cover-reason';
import { useProctoring } from '../proctoring-session';

/**
 * 풀이 화면 맨 위에 잠깐 뜨는 알림. 내용 위에 띄우면 쓰고 있는 답을 덮으므로 자리를 차지하게 둔다.
 * PhoneAlert의 바로 다음에 둔다.
 */
export function NoticeBar() {
  const proctoring = useProctoring();
  const { notices } = proctoring;
  const barRef = useRef<HTMLDivElement>(null);
  const [topPx, setTopPx] = useState(0);
  // 작업 화면을 가렸을 때는 그 위에 보인다. 평소에는 PhoneAlert가 펼친 QR 코드보다 아래에 둔다.
  const isCovered = findCoverReason(proctoring) !== null;

  // 스크롤하는 화면에서는 둘 다 맨 위에 붙으므로 PhoneAlert의 높이만큼 내려 겹치지 않게 한다.
  useLayoutEffect(() => {
    const alert = barRef.current?.previousElementSibling;
    setTopPx(alert instanceof HTMLElement ? alert.offsetHeight : 0);
  });

  return (
    <div
      ref={barRef}
      role="status"
      className={joinClassNames(
        'sticky shrink-0',
        isCovered ? 'z-(--z-toast)' : 'z-[9]',
      )}
      style={{ top: topPx }}
    >
      {notices.map(({ id, message }) => (
        <p
          key={id}
          className="text-cell flex items-start gap-3 border-b border-line bg-retry-bg px-4 py-2 text-ink"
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
