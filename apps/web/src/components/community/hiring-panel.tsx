import { IconBriefcase, IconChevronRight } from '@tabler/icons-react';
import Image from 'next/image';
import { Dialog } from '../ui/dialog';
import { useEffect, useState } from 'react';
import { POSTS, type HiringPost } from '@project-c/contracts/hiring-posts';
import { Icon } from '../ui/icon';

const KOREAN_DATE = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul',
});

function schedule(job: HiringPost, today: string) {
  if (job.start && job.start > today) {
    return job.start.slice(5).replace('-', '.') + ' 접수 시작';
  }
  if (job.deadline) {
    return job.deadline === today
      ? '오늘 마감'
      : job.deadline.slice(5).replace('-', '.') + ' 마감';
  }
  return job.url.startsWith('https://career.rememberapp.co.kr/')
    ? '채용 시 마감'
    : '상시채용';
}

export function HiringPanel() {
  // 내 홈의 공고 순서를 유지하고 한국 날짜로 마감일이 지난 공고를 제외한다.
  const [isOpen, setIsOpen] = useState(false);
  const [today, setToday] = useState('');
  useEffect(() => {
    setToday(KOREAN_DATE.format(new Date()));
  }, []);
  const jobs = POSTS.filter((job) => !job.deadline || job.deadline >= today);
  if (!today || jobs.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="채용 공고"
      className="min-w-0 rounded-panel border border-line bg-surface p-5 shadow-(--panel-shadow) max-md:p-4"
    >
      <div className="flex min-h-8 items-center justify-between gap-2">
        <h2 className="title-section flex items-center gap-2">
          <Icon icon={IconBriefcase} size={19} className="text-(--accent)" />{' '}
          채용 공고
        </h2>
        {jobs.length > 3 && (
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => setIsOpen(true)}
            aria-label="채용 공고 전체 보기"
            className="text-caption flex min-h-8 items-center gap-0.5 text-muted hover:text-blue-hover"
          >
            전체 보기 <Icon icon={IconChevronRight} size={15} />
          </button>
        )}
      </div>
      <JobList jobs={jobs.slice(0, 3)} today={today} />
      <Dialog
        title="채용 공고"
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
      >
        <div className="max-h-[65dvh] overflow-y-auto overscroll-contain px-1">
          <JobList jobs={jobs} today={today} />
        </div>
      </Dialog>
    </section>
  );
}

function JobList({
  jobs,
  today,
}: {
  readonly jobs: readonly HiringPost[];
  readonly today: string;
}) {
  return (
    <ul className="mt-1 divide-y divide-line-row">
      {jobs.map((job) => (
        <li key={job.url} className="py-3.5 last:pb-0">
          <a
            href={job.url}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex items-center gap-3 text-sm"
          >
            <span
              className="relative h-10 w-14 shrink-0 overflow-hidden rounded-small"
              style={{ backgroundColor: job.color }}
            >
              <Image
                src={job.logo}
                alt=""
                fill
                unoptimized
                className="object-contain p-1"
              />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1">
                <strong className="font-semibold text-ink">
                  {job.company}
                </strong>
                <span className="text-caption text-(--accent-ink)">
                  {schedule(job, today)}
                </span>
              </span>
              <span className="mt-1 block leading-snug break-keep text-body group-hover:text-blue-hover">
                {job.title}
              </span>
            </span>
            <span className="visually-hidden">새 탭에서 공고 열기</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
