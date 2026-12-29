import { useState } from 'react';
import { IconDots, IconSearch } from '@tabler/icons-react';
import { intakeStates, type HiringData } from '@project-c/contracts';
import s from './opening-list.module.css';
import common from './hiring.module.css';

export type Opening = HiringData['jobs'][number];
const created = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });
const intakeOf = (j: Opening) =>
  j.closed ? '접수 마감' : (j.intake ?? '미설정');
const summary = (j: Opening) =>
  [j.department, j.experience, j.employment].filter(Boolean).join(' · ');

export function OpeningFields({ job }: { job?: Opening }) {
  return (
    <div className={common.assign}>
      <label>
        직무
        <input
          name="department"
          placeholder="예) 개발"
          maxLength={50}
          defaultValue={job?.department}
        />
      </label>
      <label>
        경력
        <input
          name="experience"
          placeholder="예) 신입"
          maxLength={50}
          defaultValue={job?.experience}
        />
      </label>
      <label>
        고용 형태
        <input
          name="employment"
          placeholder="예) 정규직"
          maxLength={50}
          defaultValue={job?.employment}
        />
      </label>
      <label>
        접수 상태
        <select
          name="intake"
          defaultValue={job ? (job.intake ?? '') : '접수 중'}
        >
          <option value="">미설정</option>
          {intakeStates.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
    </div>
  );
}

interface Props {
  jobs: Opening[];
  closed: boolean;
  onTab: (closed: boolean) => void;
  onOpen: (id: string) => void;
  onManage: (job: Opening, action: 'edit' | 'close') => void;
  canManage: (job: Opening) => boolean;
}

export function OpeningList({
  jobs,
  closed,
  onTab,
  onOpen,
  onManage,
  canManage,
}: Props) {
  const [query, search] = useState('');
  const [status, filter] = useState('');
  const term = query.trim().toLocaleLowerCase();
  const visible = jobs.filter(
    (j) =>
      j.closed === closed &&
      (!status || intakeOf(j) === status) &&
      (j.title + ' ' + summary(j)).toLocaleLowerCase().includes(term),
  );
  return (
    <>
      <div className={s.bar}>
        <div className={s.tabs}>
          {[false, true].map((c) => (
            <button
              key={String(c)}
              aria-pressed={c === closed}
              onClick={() => {
                onTab(c);
                filter('');
              }}
            >
              {c ? '마감' : '진행 중'}{' '}
              <span>{jobs.filter((j) => j.closed === c).length}</span>
            </button>
          ))}
        </div>
        <div className={s.controls}>
          <label className={s.search}>
            <IconSearch size={17} aria-hidden />
            <input
              type="search"
              aria-label="공고 검색"
              placeholder="공고명, 직무 검색"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          {!closed && (
            <select
              aria-label="접수 상태 필터"
              value={status}
              onChange={(e) => filter(e.target.value)}
            >
              <option value="">접수 상태 전체</option>
              {[...intakeStates, '미설정'].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          )}
        </div>
      </div>
      {visible.length ? (
        <table className={s.openings}>
          <thead>
            <tr>
              <th>공고명</th>
              <th>채용 상태</th>
              <th>접수 상태</th>
              <th>생성일</th>
              <th aria-label="공고 관리" />
            </tr>
          </thead>
          <tbody>
            {visible.map((j) => (
              <tr key={j.id}>
                <td>
                  <button className={s.name} onClick={() => onOpen(j.id)}>
                    {j.title}
                  </button>
                  {summary(j) && <small>{summary(j)}</small>}
                </td>
                <td>
                  <span className={closed ? s.inactive : s.active}>
                    {closed ? '마감' : '진행 중'}
                  </span>
                </td>
                <td>
                  <span className={s.intake} data-status={intakeOf(j)}>
                    {intakeOf(j)}
                  </span>
                </td>
                <td>
                  <time dateTime={j.createdAt}>
                    {created.format(new Date(j.createdAt)).replaceAll('-', '.')}
                  </time>
                </td>
                <td>
                  <details
                    className={s.more}
                    onBlur={(event) => {
                      if (!event.currentTarget.contains(event.relatedTarget))
                        event.currentTarget.open = false;
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') {
                        event.currentTarget.open = false;
                        event.currentTarget.querySelector('summary')?.focus();
                      }
                    }}
                  >
                    <summary aria-label={j.title + ' 더보기'}>
                      <IconDots size={19} />
                    </summary>
                    <div
                      onClick={(e) => {
                        e.currentTarget
                          .closest('details')
                          ?.removeAttribute('open');
                      }}
                    >
                      <button onClick={() => onOpen(j.id)}>지원자 보드</button>
                      {canManage(j) && (
                        <>
                          {!closed && (
                            <button onClick={() => onManage(j, 'edit')}>
                              공고 수정
                            </button>
                          )}
                          <button onClick={() => onManage(j, 'close')}>
                            {closed ? '공고 재개' : '공고 마감'}
                          </button>
                        </>
                      )}
                    </div>
                  </details>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className={common.empty}>
          {term || status ? (
            <>
              조건에 맞는 공고가 없습니다.{' '}
              <button
                className={s.reset}
                onClick={() => {
                  search('');
                  filter('');
                }}
              >
                초기화
              </button>
            </>
          ) : closed ? (
            '마감한 공고가 없습니다.'
          ) : (
            '진행 중인 공고가 없습니다.'
          )}
        </div>
      )}
    </>
  );
}
