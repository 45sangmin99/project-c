'use client';

import { useProblemNavigation } from '@/components/problems/musinsa-flow';
import Link from 'next/link';
import {
  useHistory,
  submittedDay,
} from '@/components/solver/practice/use-history';
import type { CompletedExample } from '@/lib/server/replays/assigned';
import {
  IconArrowUpRight,
  IconChevronRight,
  IconSearch,
  IconX,
} from '@tabler/icons-react';
import { Icon } from '@/components/ui/icon';
import type { HomeRow, Surface } from './home-schema';
import styles from './workspace-records.module.css';

type RecordsProps = {
  examples?: CompletedExample[];
  kind: 'history' | 'analysis' | 'jobs' | 'problems';
  surface: Surface;
  query?: string;
  date?: string;
  role?: string;
  onFilter: (filter: { query?: string; role?: string }) => void;
};

const STATUSES = [
  { state: 'in-progress', label: '진행 중', color: '#e58436' },
  { state: 'paused', label: '일시정지', color: '#d3b581' },
  { state: 'submitted', label: '제출', color: '#99b27f' },
  { state: 'completed', label: '완료', color: '#46633d' },
] as const;

function Summary({ rows }: { rows: HomeRow[] }) {
  let end = 0;
  const counts = STATUSES.map((status) => {
    const count = rows.filter((r) => r.state === status.state).length;
    const start = end;
    end += (count / rows.length) * 100;
    return {
      ...status,
      count,
      segment: status.color + ' ' + start + '% ' + end + '%',
    };
  });
  const roles = new Map<string, number>();
  for (const row of rows) {
    const role = row.role || '기타';
    roles.set(role, (roles.get(role) ?? 0) + 1);
  }
  return (
    <div className={styles.summary}>
      <div className={styles.chart}>
        <div
          className={styles.ring}
          style={{
            background:
              'conic-gradient(' + counts.map((c) => c.segment).join(',') + ')',
          }}
        >
          <div>
            <strong>{rows.length}</strong>문제
          </div>
        </div>
        <div className={styles.legend}>
          {counts.map(({ label, color, count }) => (
            <div key={label}>
              <i style={{ backgroundColor: color }} />
              {label}
              <b>{count}</b>
            </div>
          ))}
        </div>
      </div>
      <strong>직무별 연습</strong>
      {Array.from(roles)
        .sort((a, b) => b[1] - a[1])
        .map(([role, count]) => (
          <div className={styles.bar} key={role}>
            <span>{role}</span>
            <div>
              <i style={{ width: (count / rows.length) * 100 + '%' }} />
            </div>
            <b>{count}</b>
          </div>
        ))}
    </div>
  );
}

function dateLabel(date: string) {
  return date.slice(5).replace('-', '.');
}

function Job({ row, today }: { row: HomeRow; today: string }) {
  const { start, deadline } = row;
  const label =
    deadline === today
      ? '오늘 마감'
      : deadline
        ? dateLabel(deadline) + ' 마감'
        : start
          ? dateLabel(start) + ' 시작'
          : '';
  return (
    <a
      className={styles.entry}
      href={row.jobUrl}
      target="_blank"
      rel="noopener noreferrer"
    >
      {row.logo && (
        <span
          className={styles.logo}
          style={{ backgroundImage: 'url(' + row.logo + ')' }}
        />
      )}
      <div className={styles.copy}>
        <div className={styles.meta}>
          <b>{row.company}</b>
          {row.role}
          <span>{label}</span>
        </div>
        <strong>{row.position}</strong>
      </div>
      <Icon icon={IconArrowUpRight} size={16} />
    </a>
  );
}

function Problem({
  row,
  history,
  href,
  round,
}: {
  row: HomeRow;
  history: boolean;
  href?: string;
  round?: number;
}) {
  const status = STATUSES.find((s) => s.state === row.state);
  const resume = row.state === 'paused' || row.state === 'in-progress';
  const path = '/problems/' + (row.problemId ?? row.id);
  const suffix = history ? (resume ? '/solve' : '/result') : '';
  const target = href ?? path + suffix;
  const onNavigate = useProblemNavigation(target);
  return (
    <Link
      prefetch={false}
      className={styles.entry}
      href={target}
      onNavigate={onNavigate}
    >
      <div className={styles.copy}>
        <div className={styles.meta}>
          {history && status && (
            <>
              <i style={{ backgroundColor: status.color }} />
              {status.label}
            </>
          )}
          <b>{row.client}</b>
          {round && <span>{round}회차</span>}
          {history ? row.submitted?.replaceAll('-', '.') : row.role}
          {!history && row.duration && <span>{row.duration}분</span>}
        </div>
        <strong>{row.title}</strong>
      </div>
      {history && (
        <span className={styles.action}>
          {resume ? '이어풀기' : '결과 보기'}
        </span>
      )}
      <Icon icon={IconChevronRight} size={15} />
    </Link>
  );
}

function normalize(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/\s/g, '');
}

export function WorkspaceRecords({
  examples = [],
  kind,
  surface,
  query = '',
  role = '',
  date,
  onFilter,
}: RecordsProps) {
  const term = query;
  const jobs = kind === 'jobs';
  const practice = kind === 'analysis' || kind === 'history';
  const fetchHistory =
    kind === 'history' && surface.problems.some((p) => p.workspace);
  const { rows: attempts, failed } = useHistory(fetchHistory);
  const byId = new Map(surface.problems.map((p) => [p.problemId ?? p.id, p]));
  const saved = new Map(attempts?.map((a) => [a.attemptId, a]));
  const historyRows: HomeRow[] = (attempts ?? []).flatMap((a) => {
    const p = byId.get(a.problemId);
    if (!p?.workspace) return [];
    return [
      {
        ...p,
        id: a.attemptId,
        problemId: a.problemId,
        submitted: submittedDay(a),
        state: a.reviewed ? 'completed' : 'submitted',
      },
    ];
  });
  const source = jobs ? surface.jobs : [...historyRows, ...surface.problems];
  const rows = source.filter((row) => {
    if (practice && (!row.state || row.state === 'new')) return false;
    if (!date) return true;
    if (!jobs) return row.submitted === date;
    return (
      row.start === date ||
      row.deadline === date ||
      (row.start && row.deadline && row.start < date && row.deadline > date)
    );
  });
  const roles = Array.from(
    new Set(rows.flatMap((r) => (r.role ? [r.role] : []))),
  ).sort((a, b) => a.localeCompare(b, 'ko'));
  const tokens = term.trim().split(/\s+/).map(normalize);
  const visible = rows.filter((row) => {
    if (role && row.role !== role) return false;
    const fields = jobs
      ? [row.company, row.position, row.role, row.stage]
      : [row.title, row.client, row.role];
    return tokens.every((token) =>
      fields.some((field) => field && normalize(field).includes(token)),
    );
  });
  const completed =
    kind === 'history' && !date
      ? examples.filter(
          (e) =>
            (!role || role === e.role) &&
            tokens.every((t) =>
              normalize(e.client + e.title + e.role).includes(t),
            ),
        )
      : [];
  if (kind === 'history') {
    visible.sort((a, b) =>
      (b.submitted ?? '9999').localeCompare(a.submitted ?? '9999'),
    );
  }

  return (
    <div className={styles.root}>
      <div className={styles.scroll}>
        {(!practice || query || date) && (
          <div className={styles.tools}>
            {date && (
              <div className={styles.date}>
                {date.replaceAll('-', '.')} {jobs ? '모집 중' : '제출 기록'}
              </div>
            )}
            {(!practice || query) && (
              <div className={styles.filters}>
                <label>
                  <Icon icon={IconSearch} size={16} />
                  <input
                    aria-label="검색어"
                    placeholder={jobs ? '기업·공고 검색' : '기업·문제 검색'}
                    maxLength={100}
                    value={term}
                    onChange={(e) => onFilter({ query: e.target.value })}
                  />
                  {term && (
                    <button
                      type="button"
                      aria-label="검색어 지우기"
                      onClick={() => onFilter({ query: '' })}
                    >
                      <Icon icon={IconX} size={14} />
                    </button>
                  )}
                </label>
                {!practice && (
                  <select
                    aria-label="직무"
                    value={role}
                    onChange={(e) => onFilter({ role: e.target.value })}
                  >
                    <option value="">전체 직무</option>
                    {roles.map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                )}
              </div>
            )}
          </div>
        )}
        {completed.map((e) => (
          <a key={e.href} className={styles.entry} href={e.href}>
            <div className={styles.copy}>
              <div className={styles.meta}>
                참고 예시 <b>{e.client}</b>공개 풀이 재구성 · {e.score} /{' '}
                {e.maximum}
              </div>
              <strong>{e.title}</strong>
            </div>
            <span className={styles.action}>평가 결과 보기</span>
            <Icon icon={IconChevronRight} size={15} />
          </a>
        ))}
        {failed && <p role="status">제출 기록을 불러오지 못했어요.</p>}
        {fetchHistory && !attempts && !failed ? (
          <p role="status">제출 기록을 불러오는 중이에요.</p>
        ) : !visible.length && !completed.length && !failed ? (
          <div className={styles.empty} role="status">
            {term || role
              ? '검색 결과가 없어요.'
              : jobs
                ? '해당하는 공고가 없어요.'
                : date
                  ? '이날 제출한 문제가 없어요.'
                  : practice
                    ? '아직 연습 기록이 없어요.'
                    : '해당하는 문제가 없어요.'}
            {(term || role) && (
              <button
                type="button"
                onClick={() => {
                  onFilter({ query: '', role: '' });
                }}
              >
                검색 초기화
              </button>
            )}
            {!term && !role && practice && !date && (
              <a href="/problems">문제 찾기</a>
            )}
          </div>
        ) : kind === 'analysis' ? (
          <Summary rows={visible} />
        ) : (
          visible.map((row) =>
            jobs ? (
              <Job key={row.id} row={row} today={surface.today} />
            ) : (
              <Problem
                key={row.id}
                row={row}
                round={saved.get(row.id)?.round}
                href={
                  saved.has(row.id)
                    ? '/problems/' + row.problemId + '/solve?attempt=' + row.id
                    : undefined
                }
                history={kind === 'history'}
              />
            ),
          )
        )}
      </div>
    </div>
  );
}
