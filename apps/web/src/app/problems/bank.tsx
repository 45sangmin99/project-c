'use client';
import { useState, useEffect } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  ChevronRight,
  Clock3,
  LayoutGrid,
  Search,
  Layers,
  MessagesSquare,
  ChartColumn,
  ShieldCheck,
} from 'lucide-react';
import { TRACKS, TASKS, pathFor } from './catalog';
import { statusFor } from './progress';
import s from './bank.module.css';

const TYPES = [...new Set(TASKS.map((t) => t.type))];
const ICONS = [Layers, MessagesSquare, ChartColumn, ShieldCheck];
const keyFor = (id: string) => 'judge:saved:' + id;
export function Bank() {
  const [company, setCompany] = useState('');
  const [type, setType] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const [saved, setSaved] = useState<string[]>([]);
  const [progress, setProgress] = useState<Record<string, string>>({});
  const [error, setError] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const id = params.get('company') ?? '';
    const category = params.get('type') ?? '';
    if (TRACKS.some((track) => track.id === id)) setCompany(id);
    if (TYPES.includes(category)) setType(category);
    setQuery(params.get('q') ?? '');
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready) return;
    const url = new URL(location.href);
    for (const [key, value] of Object.entries({ company, type, q: query })) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    if (url.href !== location.href)
      history.replaceState(history.state, '', url);
  }, [company, type, query, ready]);
  useEffect(() => {
    function refresh() {
      setProgress(
        Object.fromEntries(TASKS.map((t) => [t.id, statusFor(t.id)])),
      );
      try {
        setSaved(
          TASKS.filter((t) => localStorage.getItem(keyFor(t.id)) === '1').map(
            (t) => t.id,
          ),
        );
      } catch {
        setError(true);
      }
    }
    refresh();
    window.addEventListener('pageshow', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('pageshow', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);
  function toggle(id: string) {
    const active = saved.includes(id);
    try {
      if (active) localStorage.removeItem(keyFor(id));
      else localStorage.setItem(keyFor(id), '1');
      setSaved(active ? saved.filter((k) => k !== id) : [...saved, id]);
    } catch {
      setError(true);
    }
  }
  function reset() {
    setCompany('');
    setType('');
    setQuery('');
    setFilter('');
  }
  const track = TRACKS.find((t) => t.id === company);
  const relevant = TASKS.filter(
    (t) => !company || t.companies.includes(company),
  );
  const rows = relevant.filter(
    (t) =>
      (!type || t.type === type) &&
      (!filter ||
        (filter === '저장한 문제'
          ? saved.includes(t.id)
          : progress[t.id] === filter)) &&
      [
        t.id,
        t.title,
        t.summary,
        t.examLabel,
        t.type,
        ...TRACKS.filter((c) => t.companies.includes(c.id)).map((c) => c.name),
      ]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <main className={'wrap ' + s.bank}>
      <div className={s.top}>
        <h1>연습 문제</h1>
        <label className={s.search}>
          <Search size={19} />
          <input
            aria-label="문제 검색"
            type="search"
            placeholder="문제명, 유형, 기업 검색"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      <section aria-label="기업별 전형 대비">
        <div className={s.tracks}>
          <button
            aria-pressed={!company}
            onClick={() => {
              setCompany('');
              setType('');
            }}
          >
            <LayoutGrid size={26} />
            <span>전체 기업</span>
          </button>
          {TRACKS.map((c) => (
            <button
              key={c.id}
              aria-label={c.name + ' ' + c.exam}
              aria-pressed={company === c.id}
              onClick={() => {
                setCompany(c.id === company ? '' : c.id);
                setType('');
              }}
            >
              <img src={'/marks/' + c.id + '.svg'} alt={c.name} />
              <span>{c.exam}</span>
            </button>
          ))}
        </div>
        {track && (
          <div className={s.info}>
            <a target="_blank" rel="noopener noreferrer" href={track.url}>
              전형 안내 <ArrowUpRight size={16} />
            </a>
            <strong>
              {track.name} · {track.period}
            </strong>
            <p>{track.description}</p>
            <p>
              <b>추천 연습</b> {track.tip}
            </p>
          </div>
        )}
      </section>
      <section aria-label="유형별 연습">
        <div className={s.bar}>
          <div className={s.types}>
            {[
              '',
              ...TYPES.filter((k) => relevant.some((t) => t.type === k)),
            ].map((k) => (
              <button
                key={k}
                aria-pressed={type === k}
                onClick={() => setType(k)}
              >
                {k || '전체'}{' '}
                <span>{relevant.filter((t) => !k || t.type === k).length}</span>
              </button>
            ))}
          </div>
          <select
            aria-label="내 상태"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">내 상태 전체</option>
            {['미응시', '진행 중', '완료', '저장한 문제'].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </div>
        {error && (
          <p role="alert">
            브라우저에서 저장된 문제를 불러오거나 변경할 수 없습니다.
          </p>
        )}
        <div className={s.head}>
          <span>문제</span>
          <span>유형</span>
          <span>연습 시간</span>
          <span>내 상태</span>
        </div>
        {rows.map((t) => {
          const Icon = ICONS[TYPES.indexOf(t.type)] ?? Layers;
          const status = progress[t.id] ?? '미응시';
          return (
            <div key={t.id} className={s.row}>
              <a
                className={s.item}
                href={
                  t.id === '1024' && status === '완료'
                    ? '/problems/1024/analysis'
                    : pathFor(t)
                }
              >
                <span className={s.desc}>
                  <i data-id={t.id}>
                    <Icon size={23} />
                  </i>
                  <span>
                    <strong>{t.title}</strong>
                    {t.examLabel && (
                      <span className={s.exam}>{t.examLabel}</span>
                    )}
                    <small>{t.summary}</small>
                  </span>
                </span>
                <span>{t.type}</span>
                <span>
                  <Clock3 size={16} />
                  {t.minutes}분
                </span>
                <span data-status={status}>{status}</span>
                <ChevronRight size={18} />
              </a>
              <button
                className={s.save}
                aria-label={t.title + ' 저장'}
                title="문제 저장"
                aria-pressed={saved.includes(t.id)}
                onClick={() => toggle(t.id)}
              >
                <Bookmark
                  size={20}
                  fill={saved.includes(t.id) ? 'currentColor' : 'none'}
                />
              </button>
            </div>
          );
        })}
        {!rows.length && (
          <div className={s.empty}>
            조건에 맞는 문제가 없습니다.
            <button onClick={reset}>필터 초기화</button>
          </div>
        )}
      </section>
    </main>
  );
}
