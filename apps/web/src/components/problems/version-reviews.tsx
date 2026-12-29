'use client';
import { useEffect, useState, type FormEvent } from 'react';
import {
  publishedReviews,
  problemRating,
  type ProblemRating,
  type PublicSummary,
  type WorkspaceStatus,
} from '@project-c/contracts';
import { z } from 'zod';
import { Button } from '../ui/button';
import { sendJson } from '@/lib/send-json';

export function VersionReviews({
  problem,
}: {
  readonly problem: PublicSummary;
}) {
  const [items, setItems] = useState<z.infer<typeof publishedReviews>>();
  const [error, setError] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    void fetch('/api/practice-problems/' + problem.id + '/reviews', {
      cache: 'no-store',
      signal: abort.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data = publishedReviews.parse(await response.json());
        if (!abort.signal.aborted) setItems(data);
      })
      .catch(() => {
        if (!abort.signal.aborted) setError(true);
      });
    return () => abort.abort();
  }, [problem.id, problem.versionId]);
  const versions = items?.versions ?? [
    {
      number: problem.number,
      current: true,
      averageRating: problem.averageRating,
      ratingCount: problem.ratingCount,
    },
  ];
  return (
    <section className="min-w-0 border-t border-divider pt-6 lg:col-start-1">
      <h2 className="title-section text-ink">실습 리뷰</h2>
      {error && (
        <p role="status" className="text-cell mt-2">
          지금은 리뷰를 불러올 수 없습니다.
        </p>
      )}
      {[...versions]
        .sort((a, b) => Number(b.current) - Number(a.current))
        .map((version) => {
          const records =
            items?.reviews.filter((r) => r.number === version.number) ?? [];
          const title = (
            <span className="text-cell font-semibold text-ink">
              {version.number}판 ·{' '}
              {version.averageRating === null
                ? '아직 리뷰가 없습니다'
                : `평점 ${version.averageRating.toFixed(1)} / 5 · ${version.ratingCount}개`}
            </span>
          );
          const list = (
            <ul className="divide-y divide-line">
              {records.map((r, i) => (
                <li className="grid gap-1.5 py-4" key={r.createdAt + '-' + i}>
                  <div className="text-caption text-muted">
                    {r.stars}점 ·{' '}
                    {new Date(r.createdAt).toLocaleDateString('ko-KR', {
                      timeZone: 'Asia/Seoul',
                    })}
                  </div>
                  <p className="text-reading whitespace-pre-wrap wrap-anywhere">
                    {r.review}
                  </p>
                </li>
              ))}
            </ul>
          );
          return version.current ? (
            <div key={version.number} className="mt-3">
              {title}
              {list}
            </div>
          ) : (
            <details
              key={version.number}
              className="mt-4 border-t border-line pt-4"
            >
              <summary className="cursor-pointer">이전 공개판　{title}</summary>
              {list}
            </details>
          );
        })}
    </section>
  );
}

const ownRating = z.object({ rating: problemRating.nullable() });

export function WriteReview({
  attempt,
}: {
  readonly attempt: WorkspaceStatus;
}) {
  const path =
    '/practice-problems/' + attempt.problemId + '/reviews/' + attempt.attemptId;
  const [rating, setRating] = useState<ProblemRating | null>();
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const [stars, setStars] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => {
    const abort = new AbortController();
    void fetch('/api' + path, { cache: 'no-store', signal: abort.signal })
      .then(async (result) => {
        if (!result.ok) throw new Error();
        const saved = ownRating.parse(await result.json());
        if (!abort.signal.aborted) setRating(saved.rating);
      })
      .catch(() => {
        if (!abort.signal.aborted)
          setError('리뷰를 확인하지 못했어요. 잠시 후 다시 열어 주세요.');
      });
    return () => abort.abort();
  }, [path]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = problemRating.safeParse({ stars, review: text });
    if (busy || rating !== null || !parsed.success) return;
    setBusy(true);
    try {
      const response = await sendJson('POST', path, parsed.data);
      if (response?.ok) {
        setRating(problemRating.parse(await response.json()));
        setError('');
      } else
        setError(
          response?.status === 409
            ? '이 응시에는 이미 리뷰가 있어요.'
            : '등록하지 못했습니다. 잠시 후 다시 시도해 주세요.',
        );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="mt-8 max-w-2xl border-t border-divider pt-6"
      aria-label="실습 리뷰 작성"
    >
      <h2 className="title-section">
        {attempt.pinnedProblem?.number && attempt.pinnedProblem.number + '판 '}
        실습 리뷰
      </h2>
      {rating ? (
        <p className="text-reading mt-3 whitespace-pre-wrap wrap-anywhere">
          내 평점 {rating.stars}점 · {rating.review}
        </p>
      ) : rating === null ? (
        <form
          className="mt-4 grid gap-3"
          onSubmit={(event) => void submit(event)}
        >
          <fieldset className="flex flex-wrap gap-3">
            <legend className="text-cell mb-2">풀이 경험은 어땠나요?</legend>
            {[1, 2, 3, 4, 5].map((value) => (
              <label
                key={value}
                className="inline-flex min-h-10 cursor-pointer items-center gap-1.5"
              >
                <input
                  type="radio"
                  name="stars"
                  required
                  checked={stars === value}
                  onChange={() => setStars(value)}
                />
                {value}점
              </label>
            ))}
          </fieldset>
          <label className="text-cell grid gap-2">
            공개 리뷰
            <textarea
              value={text}
              required
              maxLength={1000}
              rows={3}
              className="rounded-lg border border-divider bg-surface p-3 text-ink"
              onChange={(e) => setText(e.target.value)}
              placeholder="개인정보와 정답을 제외하고, 연습에 도움이 된 점을 적어 주세요."
            />
          </label>
          <div className="flex items-center justify-between gap-3">
            <p className="text-caption">
              이번에 푼 버전에 한 번만 등록할 수 있어요.
            </p>
            <Button
              type="submit"
              variant="primary"
              disabled={!stars || !text.trim() || busy}
            >
              {busy ? '등록 중' : '리뷰 등록'}
            </Button>
          </div>
        </form>
      ) : null}
      {error && (
        <p className="text-cell mt-3" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
