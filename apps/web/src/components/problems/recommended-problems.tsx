'use client';

import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { IconButton } from '../ui/button';
import { Icon } from '../ui/icon';
import { MetaLine } from '../ui/layout';
import type { ProblemRecommendation } from './problem';

interface RecommendedProblemsProps {
  readonly recommendations: readonly ProblemRecommendation[];
}

/** 화면 오른쪽 끝까지 이어지는 가로 목록. 첫 카드는 본문의 왼쪽 끝에 맞춘다. */
export function RecommendedProblems({
  recommendations,
}: RecommendedProblemsProps) {
  const listRef = useRef<HTMLUListElement>(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);

  useEffect(() => {
    const list = listRef.current;
    if (!list) {
      return;
    }

    function updateButtons(): void {
      if (!list) {
        return;
      }
      // 화면 배율에 따라 스크롤 위치가 소수로 나와서 1px까지는 끝으로 본다.
      setCanGoBack(list.scrollLeft > 1);
      setCanGoForward(
        list.scrollLeft + list.clientWidth < list.scrollWidth - 1,
      );
    }

    // 관찰을 시작할 때도 한 번 불리므로 처음 상태를 따로 계산하지 않는다.
    const resizeObserver = new ResizeObserver(updateButtons);
    resizeObserver.observe(list);
    list.addEventListener('scroll', updateButtons, { passive: true });
    return () => {
      resizeObserver.disconnect();
      list.removeEventListener('scroll', updateButtons);
    };
  }, []);

  function scrollList(direction: 1 | -1): void {
    const list = listRef.current;
    list?.scrollBy({ left: direction * list.clientWidth * 0.75 });
  }

  return (
    <section aria-labelledby="recommended-title">
      <div className="container flex items-center justify-between gap-3">
        <h2 id="recommended-title" className="title-section">
          나에게 맞는 문제
        </h2>
        <div className="flex gap-1">
          <IconButton
            label="이전 추천 문제"
            disabled={!canGoBack}
            onClick={() => scrollList(-1)}
          >
            <Icon icon={IconChevronLeft} size={20} />
          </IconButton>
          <IconButton
            label="다음 추천 문제"
            disabled={!canGoForward}
            onClick={() => scrollList(1)}
          >
            <Icon icon={IconChevronRight} size={20} />
          </IconButton>
        </div>
      </div>
      <ul
        ref={listRef}
        className="mt-3 flex snap-x snap-proximity scroll-px-(--list-edge) gap-3.5 overflow-x-auto px-(--list-edge) py-1 [--list-edge:max(var(--page-margin),calc((100%-var(--container))/2))] [scrollbar-width:none] motion-safe:scroll-smooth"
      >
        {recommendations.map(({ problem, reason }) => (
          <li
            key={problem.id}
            className="flex w-[300px] shrink-0 snap-start max-md:w-[264px]"
          >
            <Link
              href={`/problems/${problem.id}`}
              className="flex w-full flex-col rounded-panel border border-line bg-surface p-5 hover:border-control-border-hover hover:bg-row-hover"
            >
              <span className="text-caption text-blue-hover">{reason}</span>
              <strong className="title-sub mt-1.5 text-ink">
                {problem.title}
              </strong>
              <span className="text-cell mt-2 mb-5">“{problem.request}”</span>
              <span className="mt-auto">
                <MetaLine>
                  <span>{problem.difficulty}</span>
                  <span>{problem.timeLimitMinutes}분</span>
                  <span>{problem.client}</span>
                </MetaLine>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
