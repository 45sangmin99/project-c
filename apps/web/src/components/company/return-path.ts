import type { ExamOpening } from '@project-c/contracts';
import { z } from 'zod';

/**
 * 평가 화면을 연 곳. 평가 기록, 감독 현황판, 역량 비교.
 * 평가 기록 → 현황판 → 기록처럼 이어서 열면 주소에 순서대로 쌓고, 되돌아갈 때 하나씩 뺀다.
 */
const originSchema = z.enum(['exams', 'monitor', 'compare']);
export type Origin = z.infer<typeof originSchema>;

const ORIGIN_PARAM = 'from';
/** 기록에서 처음 보여 줄 장면. 다른 화면에는 넘기지 않는다. */
const SCENE_PARAM = 'scene';

/** 되돌아갈 곳의 이름. 메뉴와 같은 이름을 쓴다. */
export const EXAMS_LABEL = '평가 기록';

interface Destination {
  readonly href: string;
  readonly label: string;
}

type PageSearch = Readonly<Record<string, string | string[] | undefined>>;

/** 서버 컴포넌트가 받은 searchParams를 옮긴다. */
export function toSearchParams(search: PageSearch): URLSearchParams {
  return new URLSearchParams(
    Object.entries(search).flatMap(([key, value]) =>
      [value ?? []].flat().map((text) => [key, text]),
    ),
  );
}

/** 연 곳을 주소에 더한다. 앞에서부터 차례로 거쳐 온 곳이다. */
export function addOrigins(href: string, origins: readonly Origin[]): string {
  const url = new URL(href, 'http://localhost');
  origins.forEach((origin) => url.searchParams.append(ORIGIN_PARAM, origin));
  return url.pathname + url.search + url.hash;
}

export function listOrigins(search: URLSearchParams): readonly Origin[] {
  return search.getAll(ORIGIN_PARAM).flatMap((origin) => {
    const { data } = originSchema.safeParse(origin);
    return data ?? [];
  });
}

export function createMonitorHref(examId: string): string {
  return `/company/exams/${encodeURIComponent(examId)}/monitor`;
}

export function createCompareHref(examId: string): string {
  return `/company/exams/${encodeURIComponent(examId)}/compare`;
}

/**
 * 바로 앞에 거쳐 온 화면. 채용 공고의 링크에는 연 곳이 적혀 있지 않으므로, 적혀 있지 않으면 평가를 연결한 공고로
 * 간다. 공고가 없으면 평가 기록에서 이 평가를 펼친다.
 */
export function findReturn(
  search: URLSearchParams,
  examId: string,
  opening?: ExamOpening | null,
): Destination {
  const origins = listOrigins(search);
  const last = origins.at(-1);
  const previous = origins.slice(0, -1);
  if (last === undefined && opening) {
    const query = new URLSearchParams({
      org: opening.organizationId,
      job: opening.id,
    });
    return { href: `/company/hiring?${query}`, label: opening.title };
  }
  if (last === 'monitor') {
    return {
      href: addOrigins(createMonitorHref(examId), previous),
      label: '감독 현황판',
    };
  }
  // 평가 기록의 탭과 검색 조건은 그대로 돌려준다.
  const query = new URLSearchParams(search);
  query.delete(ORIGIN_PARAM);
  query.delete(SCENE_PARAM);
  query.set('exam', examId);
  if (last === 'compare') {
    return {
      href: addOrigins(`${createCompareHref(examId)}?${query}`, previous),
      label: '지원자 역량 비교',
    };
  }
  return {
    href: `/company/exams?${query}#${encodeURIComponent(examId)}`,
    label: EXAMS_LABEL,
  };
}
