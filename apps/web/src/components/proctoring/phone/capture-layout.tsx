import type { ReactNode } from 'react';

interface CaptureLayoutProps {
  /** 제목과 안내 */
  readonly guide: ReactNode;
  /** 카메라 화면이나 찍은 사진 */
  readonly media: ReactNode;
  /** 결과와 알림 */
  readonly children?: ReactNode;
  /** 버튼. 내용이 길어도 화면 아래에 늘 보인다. */
  readonly action: ReactNode;
}

/**
 * 휴대폰을 세우면 위에서 아래로 놓고, 남는 높이를 카메라가 모두 쓴다. 가로로 눕히면 카메라나 사진을 왼쪽에 크게 두고,
 * 안내와 버튼을 오른쪽에 놓는다. 오른쪽이 길어 화면을 내려도 왼쪽은 계속 보인다.
 */
export function CaptureLayout({
  guide,
  media,
  children,
  action,
}: CaptureLayoutProps) {
  return (
    <div className="flex flex-1 flex-col landscape-phone:grid landscape-phone:flex-none landscape-phone:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] landscape-phone:grid-rows-[auto_1fr] landscape-phone:items-start landscape-phone:gap-x-5">
      <div className="landscape-phone:col-start-2">{guide}</div>
      <div className="mt-3 flex flex-1 flex-col landscape-phone:sticky landscape-phone:top-3 landscape-phone:col-start-1 landscape-phone:row-span-2 landscape-phone:row-start-1 landscape-phone:mt-0">
        {media}
      </div>
      <div className="contents landscape-phone:col-start-2 landscape-phone:block">
        {children}
        <div className="sticky bottom-0 bg-surface pt-3 pb-2">{action}</div>
      </div>
    </div>
  );
}
