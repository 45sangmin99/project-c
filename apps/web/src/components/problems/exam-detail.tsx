import type { Exam } from './practice-exams';

export function ExamDetail({ reviews }: Pick<Exam, 'reviews'>) {
  if (!reviews.length) return null;
  return (
    <section
      id="reviews"
      className="min-w-0 scroll-mt-24 border-t border-divider pt-6 text-ink lg:col-start-1"
    >
      <h2 className="title-section mb-2">응시 후기</h2>

      <ul className="divide-y divide-line">
        {reviews.map((review) => (
          <li key={review.url}>
            <a
              href={review.url}
              target="_blank"
              rel="noreferrer"
              className="group grid min-w-0 gap-1.5 py-4"
            >
              <span className="text-cell font-semibold break-keep group-hover:underline">
                {review.title}
              </span>
              <span className="flex items-center justify-between gap-3 text-caption text-muted">
                <span className="font-medium">{review.author}</span>
                <span className="shrink-0 tabular-nums">{review.date}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
