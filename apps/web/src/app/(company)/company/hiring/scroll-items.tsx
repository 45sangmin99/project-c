import { useCallback, useState, type ReactNode, type RefCallback } from 'react';

interface ScrollItemsProps<T> {
  readonly items: readonly T[];
  readonly batch?: number;
  readonly children: (item: T, endRef?: RefCallback<HTMLElement>) => ReactNode;
}

/** 마지막 행이 보이기 직전에 다음 묶음을 렌더링한다. 전형별로 독립적으로 동작한다. */
export function ScrollItems<T>({
  items,
  batch = 40,
  children,
}: ScrollItemsProps<T>) {
  const [limit, setLimit] = useState(batch);
  const observe = useCallback(
    (row: HTMLElement | null) => {
      if (!row) return;
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            observer.disconnect();
            setLimit((current) => current + batch);
          }
        },
        { rootMargin: '0px 0px 240px' },
      );
      observer.observe(row);
      return () => observer.disconnect();
    },
    [batch],
  );

  return items
    .slice(0, limit)
    .map((item, index) =>
      children(
        item,
        index === limit - 1 && limit < items.length ? observe : undefined,
      ),
    );
}
