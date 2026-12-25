'use client';

import { IconBookmark } from '@tabler/icons-react';
import { useState } from 'react';
import { Button } from '../ui/button';
import { Icon } from '../ui/icon';

// 북마크 API가 생기기 전까지는 화면을 벗어나면 풀린다.
export function BookmarkToggle() {
  const [isBookmarked, setIsBookmarked] = useState(false);
  return (
    <Button
      aria-pressed={isBookmarked}
      onClick={() => setIsBookmarked(!isBookmarked)}
    >
      <Icon icon={IconBookmark} size={17} />
      {isBookmarked ? '북마크함' : '북마크'}
    </Button>
  );
}
