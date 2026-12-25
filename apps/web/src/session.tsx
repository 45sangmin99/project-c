'use client';

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { z } from 'zod';
import { GOALS, type Problem } from './catalog';
import { studioSchema } from './solver';

export const setupSchema = z.object({
  skills: z.array(z.string()),
  mode: z.string(),
  tools: z.array(z.string()),
});
export type Setup = z.infer<typeof setupSchema>;
export const DEFAULT_SETUP: Setup = {
  skills: [],
  mode: '단계별 승인',
  tools: ['파일 읽기', '파일 편집'],
};
const draftSchema = z.object({
  answer: z.string(),
  elapsed: z.number(),
  setup: setupSchema,
  studio: studioSchema.optional(),
});
export type Draft = z.infer<typeof draftSchema>;
const recordSchema = draftSchema.extend({
  id: z.string(),
  submitted: z.number(),
  score: z.number(),
  checks: z.array(z.boolean()),
});
export type Submission = z.infer<typeof recordSchema>;
const reviewSchema = z.object({
  id: z.string(),
  author: z.string(),
  text: z.string(),
  stars: z.number().int().min(1).max(5),
  date: z.number(),
});
export type Review = z.infer<typeof reviewSchema>;
const profileSchema = z.object({
  skills: z
    .array(z.object({ name: z.string(), description: z.string() }))
    .default([]),
  preset: setupSchema.nullable().default(null),
  goals: z.array(z.enum(GOALS)),
  bookmarks: z.array(z.string()),
  balance: z.number().nonnegative(),
  reviews: z.array(reviewSchema),
  drafts: z.record(z.string(), draftSchema),
  history: z.array(recordSchema),
});
type Profile = z.infer<typeof profileSchema>;
const DEFAULT_PROFILE: Profile = {
  skills: [],
  preset: null,
  goals: GOALS.slice(0, 3),
  bookmarks: [],
  balance: 1000,
  reviews: [],
  drafts: {},
  history: [],
};
const learnerContext = createContext<{
  profile: Profile;
  setProfile: Dispatch<SetStateAction<Profile>>;
  isReady: boolean;
  hasError: boolean;
} | null>(null);

export function useLocalState<T>(
  key: string,
  schema: z.ZodType<T>,
  initial: T,
) {
  const [value, setValue] = useState(initial);
  const [isReady, setIsReady] = useState(false);
  const [hasError, setHasError] = useState(false);
  useEffect(() => {
    try {
      const stored = localStorage.getItem(key);
      if (stored !== null) {
        setValue(schema.parse(JSON.parse(stored)));
      }
    } catch {
      setHasError(true);
    }
    setIsReady(true);
  }, [key, schema]);
  useEffect(() => {
    if (!isReady || hasError) {
      return;
    }
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      setHasError(true);
    }
  }, [value, isReady, hasError, key]);
  return { value, setValue, isReady, hasError };
}
export function LearnerProvider({ children }: { children: ReactNode }) {
  const {
    value: profile,
    setValue: setProfile,
    isReady,
    hasError,
  } = useLocalState('project-c:learner:1', profileSchema, DEFAULT_PROFILE);
  return (
    <learnerContext.Provider value={{ profile, setProfile, isReady, hasError }}>
      {hasError && (
        <div role="alert" className="warning">
          브라우저 저장소를 사용할 수 없어 변경 사항은 현재 창에서만 유지됩니다.
        </div>
      )}
      {children}
    </learnerContext.Provider>
  );
}
export function useLearner(): NonNullable<
  React.ContextType<typeof learnerContext>
> {
  const context = useContext(learnerContext);
  if (!context) {
    throw new Error('사용자 정보를 불러올 수 없습니다.');
  }
  return context;
}
export function toggleSelection<T>(list: T[], entry: T): T[] {
  return list.includes(entry)
    ? list.filter((value) => value !== entry)
    : [...list, entry];
}

export function getReviews(problem: Problem, reviews: Review[]): Review[] {
  const existing = reviews.filter((review) => review.id === problem.id);
  if (!problem.comment) {
    return existing;
  }
  return [
    ...existing,
    ...[
      problem.comment,
      '채점 기준표에서 부족한 부분을 바로 확인할 수 있었습니다.',
      '제한 시간 안에 풀이를 정리하는 연습에 도움이 됐어요.',
      '문제 상황이 구체적이라 혼자서도 시작하기 쉬웠어요.',
      '풀이를 마치고 나서 평가 항목을 다시 읽어 보길 추천합니다.',
    ]
      .slice(0, 3 + (problem.popularity % 3))
      .map((text, index) => ({
        id: problem.id,
        author: ['seojin', '새벽코딩', '정우', '개발하는 봄', '바다'][index],
        text,
        stars: index === problem.popularity % 5 ? 4 : 5,
        date: Date.UTC(2026, 4, 21 - index * 3),
      })),
  ];
}
export function averageStars(reviews: Review[]): string {
  return reviews.length
    ? (
        reviews.reduce((sum, review) => sum + review.stars, 0) / reviews.length
      ).toFixed(1)
    : '신규';
}
