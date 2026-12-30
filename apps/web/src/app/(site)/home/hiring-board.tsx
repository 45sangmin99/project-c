'use client';

import { IconArrowRight, IconSearch } from '@tabler/icons-react';
import Image from 'next/image';
import { useProblemNavigation } from '@/components/problems/musinsa-flow';
import Link from 'next/link';
import terminal from './musinsa-terminal.svg';
import musinsa from './musinsa-banner.module.css';
import { useState } from 'react';
import { Icon } from '@/components/ui/icon';
import { MUKIES, POSTS } from '@project-c/contracts/hiring-posts';
import { JobCarousel, type JobCarouselOptions } from './job-carousel';
import { UpstageArt } from './upstage-art';
import styles from './hiring-board.module.css';

const ROLES = ['디자인', '기획', '운영', '개발', '영업', '콘텐츠', '마케팅'];
const CHECKED = '2026-12-29';

function Poster({
  brand,
  label,
}: {
  readonly brand: string;
  readonly label: string;
}) {
  return (
    <svg aria-hidden="true" viewBox="0 0 500 320" className={styles.poster}>
      <g transform="rotate(8 303 156)">
        <rect
          x="119"
          y="32"
          width="330"
          height="263"
          rx="12"
          fill="var(--poster-accent)"
          stroke="currentColor"
          strokeWidth="3"
        />
      </g>
      <g transform="rotate(-6 230 160)" stroke="currentColor" strokeWidth="3">
        <rect
          x="59"
          y="28"
          width="344"
          height="257"
          rx="13"
          fill="currentColor"
        />
        <rect
          x="52"
          y="21"
          width="344"
          height="257"
          rx="13"
          fill="var(--poster-paper)"
        />
        <path d="M52 55H396" />
        <g fill="currentColor" stroke="none">
          <circle cx="70" cy="38" r="5" />
          <circle cx="86" cy="38" r="5" />
          <circle cx="102" cy="38" r="5" />
          <text
            x="73"
            y="120"
            fontFamily="Arial,sans-serif"
            fontSize="62"
            fontWeight="1000"
            letterSpacing="-4"
          >
            {brand}
          </text>
          <text
            x="72"
            y="192"
            fontFamily="Arial,sans-serif"
            fontSize="64"
            fontWeight="1000"
            letterSpacing="-5"
          >
            {label}
          </text>
          <path d="M76 214h5v39h-5zm8 0h2v39h-2zm6 0h9v39h-9zm13 0h3v39h-3zm8 0h6v39h-6zm9 0h3v39h-3zm6 0h8v39h-8zm13 0h3v39h-3zm6 0h5v39h-5zm8 0h2v39h-2zm5 0h7v39h-7zm11 0h4v39h-4zm7 0h2v39h-2z" />
        </g>
      </g>
      <g transform="translate(85 65) scale(.81) rotate(9 356 219)">
        <path
          fill="currentColor"
          d="M255 233 Q251 201 261 141 Q264 132 274 138 L318 166 Q345 158 373 165 L417 131 Q426 124 429 137 L445 213 Q461 292 354 294 Q261 300 255 233Z"
        />
        <g fill="white">
          <ellipse cx="308" cy="220" rx="22" ry="27" />
          <ellipse cx="375" cy="220" rx="22" ry="27" />
        </g>
        <ellipse cx="299" cy="217" rx="10" ry="17" />
        <ellipse cx="366" cy="217" rx="10" ry="17" />
        <path
          d="M330 252q7 8 13 0q6 8 13 0M265 229l-34 -6m34 20-32 7m202-28 33-9m-31 23 33 5"
          fill="none"
          stroke="var(--poster-highlight)"
          strokeWidth="4"
          strokeLinecap="round"
        />
      </g>
      <path
        fill="#fff"
        stroke="currentColor"
        strokeWidth="3"
        d="M427 22q3 37 34 40q-31 4-34 39q-4-35-34-39q30-3 34-40Z"
      />
    </svg>
  );
}

const FEATURES = POSTS.flatMap((post) =>
  post.banner ? [{ post, banner: post.banner }] : [],
);

function MusinsaBanner() {
  const banner = MUKIES.banner;
  const onNavigate = useProblemNavigation('/problems/' + banner?.practiceId);
  if (!banner) return null;
  return (
    <div className={musinsa.banner}>
      <div className={musinsa.info}>
        <p className={musinsa.label}>
          <strong>{MUKIES.brand} ROOKIE</strong>
          <span>{MUKIES.stage}</span>
          채용전환형 인턴
        </p>
        <h2>
          {banner.title}
          <br />
          {banner.subtitle}
        </h2>
        <p className={musinsa.schedule}>{banner.schedule}</p>
        <div className={musinsa.actions}>
          <Link
            onNavigate={onNavigate}
            className={musinsa.primary}
            href={`/problems/${banner.practiceId}`}
          >
            1기 기출 풀기 <Icon icon={IconArrowRight} />
          </Link>
          <a href={MUKIES.url} target="_blank" rel="noopener noreferrer">
            공고 보기
          </a>
        </div>
      </div>
      <div className={musinsa.scene} aria-hidden="true">
        <div className={musinsa.desk}>
          <Image
            src={terminal}
            alt=""
            draggable={false}
            width={700}
            height={350}
            unoptimized
            loading="eager"
            className={musinsa.terminal}
          />
        </div>
      </div>
    </div>
  );
}

export function FeaturedJobs(options: JobCarouselOptions) {
  return (
    <JobCarousel
      {...options}
      slides={FEATURES.map(({ post, banner }) => ({
        label: post.company,
        content:
          post === MUKIES ? (
            <MusinsaBanner />
          ) : (
            <div className={styles.feature} data-theme={banner.theme}>
              <div>
                <p>{banner.label}</p>
                <h2>
                  {banner.title}
                  <br />
                  {banner.subtitle}
                </h2>
                <p>{banner.schedule}</p>
                <div className={styles.actions}>
                  <Link href={`/problems/${banner.practiceId}`}>
                    유사 문제 풀기 <Icon icon={IconArrowRight} />
                  </Link>
                  <a href={post.url} target="_blank" rel="noopener noreferrer">
                    공고 보기
                  </a>
                </div>
              </div>
              <div>
                {banner.theme === 'upstage' ? (
                  <UpstageArt />
                ) : (
                  <Poster brand={post.brand} label={banner.poster} />
                )}
              </div>
            </div>
          ),
      }))}
    />
  );
}

export function HiringBoard() {
  const [role, setRole] = useState('전체');
  const [search, setSearch] = useState('');
  const [openOnly, setOpenOnly] = useState(true);
  const query = search.trim().toLowerCase();
  const jobs = POSTS.filter(
    (p) =>
      (role === '전체' || role === p.role) &&
      (!openOnly || !p.deadline || p.deadline >= CHECKED) &&
      [p.company, p.brand, p.title, p.stage, p.role, p.detail]
        .join(' ')
        .toLowerCase()
        .includes(query),
  ).sort((a, b) => Number(Boolean(a.banner)) - Number(Boolean(b.banner)));
  return (
    <section id="jobs" className={styles.jobs} aria-labelledby="jobs-title">
      <div className={styles.row}>
        <h2 id="jobs-title">채용공고</h2>
        <label className={styles.search}>
          <Icon icon={IconSearch} />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="기업명, 직무, 전형 검색"
            placeholder="기업명, 직무, 전형 검색"
          />
        </label>
      </div>
      <div className={styles.row}>
        <div className={styles.roles}>
          {['전체', ...ROLES].map((r) => (
            <button
              key={r}
              aria-pressed={role === r}
              onClick={() => setRole(r)}
            >
              {r}
            </button>
          ))}
        </div>
        <div className={styles.filters}>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={openOnly}
              onChange={(e) => setOpenOnly(e.target.checked)}
            />
            마감 제외
          </label>
        </div>
      </div>
      <div className={styles.meta}>
        <span aria-live="polite">공고 {jobs.length}건</span>
        <span>2026.12.28–29 확인</span>
      </div>
      <div className={styles.grid}>
        {jobs.map((p) => {
          const closed = p.deadline && p.deadline < CHECKED;
          return (
            <article key={p.url} className={styles.job}>
              <a
                href={p.url}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.postLink}
              >
                <div
                  aria-hidden="true"
                  className={styles.art}
                  style={{ backgroundColor: p.color }}
                >
                  <Image src={p.homeLogo ?? p.logo} alt="" fill unoptimized />
                </div>
                <div className={styles.company}>
                  {p.company}
                  <span>
                    {p.start && p.start > CHECKED
                      ? '접수 예정 · ' + p.start.slice(5).replace('-', '.')
                      : closed
                        ? '접수 마감'
                        : p.deadline
                          ? '~ ' + p.deadline.replaceAll('-', '.')
                          : p.url.startsWith(
                                'https://career.rememberapp.co.kr/',
                              )
                            ? '채용 시 마감'
                            : '상시채용'}
                  </span>
                </div>
                <h3>{p.title}</h3>
                <p>
                  <b>{p.stage}</b> {p.detail}
                </p>
              </a>
            </article>
          );
        })}
      </div>
      {!jobs.length && (
        <div className={styles.empty}>
          조건에 맞는 공고가 없어요.{' '}
          <button
            onClick={() => {
              setRole('전체');
              setOpenOnly(false);
              setSearch('');
            }}
          >
            전체 공고 보기
          </button>
        </div>
      )}
    </section>
  );
}
