'use client';

import { useState } from 'react';
import { Button } from '../ui/button';
import { enterFullscreen } from './fullscreen';

/** 전체 화면이 되지 않으면 할 일을 버튼 아래에 적는다. */
export function FullscreenButton() {
  const [hasFailed, setHasFailed] = useState(false);

  async function enter(): Promise<void> {
    setHasFailed(!(await enterFullscreen()));
  }

  return (
    <div>
      <Button
        variant="primary"
        size="large"
        onClick={() => {
          enter().catch(reportError);
        }}
      >
        전체 화면으로 돌아가기
      </Button>
      <p role="alert" className="text-chat mt-2.5 text-red empty:hidden">
        {hasFailed &&
          '전체 화면으로 바꾸지 못했습니다. 브라우저 설정에서 이 사이트의 전체 화면을 허용하고 다시 눌러 주세요.'}
      </p>
    </div>
  );
}
