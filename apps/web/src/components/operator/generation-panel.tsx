'use client';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  generationDashboard,
  generationDetail,
  generationKinds,
  type GenerationAction,
  type GenerationDashboard,
  type GenerationDetail,
} from '@project-c/contracts';
import { sendJson } from '@/lib/send-json';
import { Button } from '@/components/ui/button';
import styles from './generation-panel.module.css';

const path = '/admin/generation';
const stages: Record<string, string> = {
  QUEUED: '대기 중',
  RUNNING: '생성 중',
  REVIEW: '검수 중',
  HOLD: '검토 필요',
  FAILED: '생성 실패',
  PASSED: '검수 통과',
  READY: '업로드 예약',
  PREPARING: '파일 확인 중',
  PUBLISHED: '업로드 완료',
  UPLOAD_FAILED: '업로드 오류',
  SUPERSEDED: '이전 버전',
};
const failures: Record<string, string> = {
  LIMIT: '모델 사용 한도 초과',
  BUDGET: '오늘의 출제 한도 초과',
  AUTH: 'RAON 인증 확인 필요',
  INTERRUPTED: '이전 작업이 중단됐습니다.',
  FORMAT: '응답 형식을 확인할 수 없습니다.',
  STALE: '공개 목록이 바뀌었습니다. 다시 검수해 주세요.',
  REVOKED: '원본 재사용 동의가 유효하지 않습니다.',
  STOPPED: '출제 중지',
  PACKAGE: '공개 파일 형식을 확인해 주세요.',
};
function describe(code: string | null) {
  return code ? (failures[code] ?? '작업을 완료하지 못했습니다. ' + code) : '';
}
async function load(suffix = '') {
  const res = await fetch('/api' + path + suffix, { cache: 'no-store' });
  if (!res.ok)
    throw Error(
      res.status === 401
        ? '로그인 후 다시 열어 주세요.'
        : res.status === 404
          ? '관리자 권한을 확인해 주세요.'
          : '출제 전용 저장소에 연결되지 않았습니다. 서버 설정을 확인해 주세요.',
    );
  return res.json() as Promise<unknown>;
}
export function GenerationPanel() {
  const [data, setData] = useState<GenerationDashboard>();
  const [detail, setDetail] = useState<GenerationDetail>();
  const [chosen, setChosen] = useState<string[]>([]);
  const [tab, setTab] = useState('draft');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [references, setReferences] = useState<string[]>([]);
  const [retry, setRetry] = useState<GenerationAction>();
  const inFlight = useRef(false);
  const lastRead = useRef(0);
  const activeDetail = useRef('');
  const refresh = useCallback(async () => {
    const n = ++lastRead.current;
    try {
      const next = generationDashboard.parse(await load());
      if (n !== lastRead.current) return;
      setData(next);
      setFailure('');
      setChosen((prev) =>
        prev.filter((id) =>
          next.jobs.some((j) => j.id === id && j.state === 'PASSED'),
        ),
      );
    } catch (e) {
      if (n === lastRead.current)
        setFailure(
          e instanceof Error && e.name === 'Error'
            ? e.message
            : '출제 서버 응답을 확인해 주세요.',
        );
    }
  }, []);
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 7000);
    return () => clearInterval(timer);
  }, [refresh]);
  async function open(id: string) {
    activeDetail.current = id;
    try {
      const d = generationDetail.parse(await load('/' + id));
      if (activeDetail.current === id) setDetail(d);
    } catch {
      setMessage('초안을 열지 못했습니다. 목록을 다시 확인해 주세요.');
    }
  }
  async function send(action: GenerationAction) {
    const res = await sendJson('POST', path, action);
    if (!res) {
      setRetry(action);
      throw Error(
        '응답을 확인하지 못했어요. 같은 요청으로 다시 확인해 주세요.',
      );
    }
    if (!res.ok)
      throw Error(
        res.status === 409
          ? '목록이나 초안이 변경됐어요. 이미 처리된 경우를 제외하고 다시 검수해 주세요.'
          : res.status === 422
            ? '입력 내용과 개인 정보 포함 여부를 확인해 주세요.'
            : res.status === 401
              ? '다시 로그인해 주세요.'
              : '워커 연결 또는 오늘의 사용 한도를 확인해 주세요.',
      );
  }
  async function submit(actions: GenerationAction[], done: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage('');
    setRetry(undefined);
    let count = 0;
    try {
      for (const a of actions) {
        await send(a);
        count++;
      }
      setMessage(done);
      activeDetail.current = '';
      setDetail(undefined);
      setTab('draft');
      setQuery('');
    } catch (e) {
      setMessage(
        (count ? count + '건 접수. ' : '') +
          (e instanceof Error ? e.message : '처리 실패'),
      );
    } finally {
      setConfirm(false);
      await refresh();
      inFlight.current = false;
      setBusy(false);
    }
  }
  function generate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const prompt = String(f.get('prompt')).trim();
    if (prompt.length < 2) {
      setMessage('주제를 두 글자 이상 입력하세요.');
      return;
    }
    const level = f.get('level');
    void submit(
      [
        {
          action: 'create',
          key: crypto.randomUUID(),
          prompt,
          level: level === '초급' || level === '고급' ? level : '중급',
          kind: String(f.get('kind')),
          ids: references,
        },
      ],
      '출제를 요청했어요. 창을 닫아도 작업은 계속됩니다.',
    );
  }
  if (!data)
    return (
      <div className={styles.notice} role="status">
        {failure || '출제 상태를 확인하고 있어요.'}{' '}
        {failure && <Button onClick={() => void refresh()}>다시 연결</Button>}
      </div>
    );
  const { health: h, jobs, sources } = data;
  const online = h.online && !h.stopped && !busy && !failure;
  const drafts = jobs.filter(
    (j) => !['PUBLISHED', 'SUPERSEDED'].includes(j.state),
  );
  const published = jobs.filter((j) => j.state === 'PUBLISHED');
  const list = (tab === 'draft' ? drafts : published).filter((j) =>
    j.title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const ready = list.filter((j) => j.state === 'PASSED');
  const all = ready.length > 0 && ready.every((j) => chosen.includes(j.id));
  const change = (ids: string[]) => {
    setChosen(ids);
    setConfirm(false);
  };
  function settings(
    values: Partial<Pick<typeof h, 'automatic' | 'publishing' | 'stopped'>>,
  ) {
    void submit(
      [
        {
          action: 'settings',
          key: crypto.randomUUID(),
          revision: h.revision,
          automatic: h.automatic,
          publishing: h.publishing,
          stopped: h.stopped,
          ...values,
        },
      ],
      '운영 설정을 저장했어요.',
    );
  }
  return (
    <div className={styles.panel}>
      <form className={styles.composer} onSubmit={generate}>
        <div className={styles.row}>
          <h2 className="title-section">새 문제 만들기</h2>
          <span className={styles.meta} data-ready={h.online && !h.stopped}>
            {h.stopped
              ? '중지됨'
              : h.online
                ? 'RAON 연결 준비됨'
                : '워커 대기 중'}{' '}
            · 오늘 {h.calls} / {h.limit}회 · 비교 대상 {h.indexed}개
          </span>
        </div>
        <textarea
          name="prompt"
          required
          minLength={2}
          maxLength={7000}
          rows={3}
          aria-label="출제 주제"
          placeholder="예) 주문 기록에서 누락된 환불을 찾고, 고객에게 처리 결과를 설명하는 문제를 만들어 줘."
        />
        <div className={styles.row}>
          <select name="kind" aria-label="출제 유형">
            {Object.entries(generationKinds).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <select name="level" defaultValue="중급" aria-label="난이도">
            <option value="초급">초급 · 60분</option>
            <option value="중급">중급 · 90분</option>
            <option value="고급">고급 · 120분</option>
          </select>
          <span className={styles.meta}>
            주제는 RAON에 전송됩니다. 개인정보와 비밀키는 제외하세요.
          </span>
          <Button type="submit" variant="primary" disabled={!online || !!retry}>
            문제 생성
          </Button>
        </div>
        <details>
          <summary>
            참고 원본 및 자동화 ·{' '}
            {sources.filter((s) => s.state === 'SELECTED').length} / 5개 선정 ·
            자동 출제 {h.automatic ? '켜짐' : '꺼짐'}
          </summary>
          <p>
            재사용과 외부 전송이 허용된 회원 문제만 선정합니다. 5개가 모이면
            3개를 출제합니다. 직접 입력한 주제와 초기 초안은 직접 업로드해야
            합니다.
          </p>
          {sources.map((s) => (
            <label key={s.version} className={styles.row}>
              <input
                type="checkbox"
                disabled={
                  s.state !== 'SELECTED' ||
                  (!references.includes(s.version) && references.length >= 3)
                }
                checked={references.includes(s.version)}
                onChange={(e) =>
                  setReferences(
                    e.target.checked
                      ? [...references, s.version]
                      : references.filter((x) => x !== s.version),
                  )
                }
              />
              {s.title} · {s.points}점 ·{' '}
              {s.report.observations
                .map((o) => o.name + ' ' + o.score)
                .join(' / ')}
            </label>
          ))}
          <div className={styles.row}>
            <Button
              disabled={busy || h.stopped}
              onClick={() =>
                settings({ automatic: !h.automatic, publishing: false })
              }
            >
              자동 출제 {h.automatic ? '끄기' : '켜기'}
            </Button>
            <Button
              disabled={
                busy || h.stopped || !h.automatic || !h.validated.length
              }
              onClick={() => settings({ publishing: !h.publishing })}
            >
              자동 공개 {h.publishing ? '끄기' : '켜기'}
            </Button>
            <Button
              disabled={busy}
              onClick={() =>
                settings({ stopped: !h.stopped, publishing: false })
              }
            >
              {h.stopped ? '출제 재개' : '출제·업로드 중지'}
            </Button>
          </div>
          {!h.validated.length && <p>자동 공개를 허용한 유형이 없습니다.</p>}
        </details>
      </form>
      {(message || failure || h.fault) && (
        <div className={styles.notice} role="status">
          {failure || message || describe(h.fault)}{' '}
          {retry && (
            <Button
              onClick={() => void submit([retry], '접수 여부를 확인했어요.')}
            >
              같은 요청 확인
            </Button>
          )}
        </div>
      )}
      <section className={styles.archive} aria-label="생성한 문제">
        <div className={styles.row}>
          <div className={styles.tabs}>
            {[
              ['draft', '임시 저장함', drafts.length],
              ['public', '업로드 완료', published.length],
            ].map(([id, title, count]) => (
              <button
                key={id}
                type="button"
                aria-pressed={tab === id}
                onClick={() => {
                  setTab(String(id));
                  change([]);
                  setQuery('');
                }}
              >
                {title} {count}
              </button>
            ))}
          </div>
          <input
            type="search"
            placeholder="제목 검색"
            aria-label="문제 검색"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              change([]);
            }}
          />
          {tab === 'draft' && (
            <Button
              variant="primary"
              disabled={
                busy || !chosen.length || h.stopped || !!failure || !!retry
              }
              onClick={() => setConfirm(true)}
            >
              문제 업로드{chosen.length ? ' · ' + chosen.length : ''}
            </Button>
          )}
        </div>
        {confirm && (
          <div className={styles.notice}>
            <strong>{chosen.length}개를 공개 목록에 올릴까요?</strong>
            <p>
              {ready
                .filter((j) => chosen.includes(j.id))
                .map((j) => j.title)
                .join(' · ')}
            </p>
            <div className={styles.row}>
              <Button disabled={busy} onClick={() => setConfirm(false)}>
                취소
              </Button>
              <Button
                variant="primary"
                disabled={busy || !chosen.length || !!failure || h.stopped}
                onClick={() =>
                  void submit(
                    chosen.map((id) => ({
                      id,
                      action: 'publish',
                      key: crypto.randomUUID(),
                    })),
                    '업로드를 접수했어요. 자료 검증이 끝나면 목록에 표시됩니다.',
                  )
                }
              >
                공개하기
              </Button>
            </div>
          </div>
        )}
        {tab === 'draft' && !!ready.length && (
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={all}
              onChange={() => change(all ? [] : ready.map((j) => j.id))}
            />
            검수 통과 {ready.length}개 전체 선택
          </label>
        )}
        {!list.length && (
          <div className={styles.notice}>
            {query ? '검색 결과가 없습니다.' : '아직 문제가 없습니다.'}
          </div>
        )}
        {list.map((j) => (
          <div className={styles.item} key={j.id}>
            {tab === 'draft' && (
              <input
                type="checkbox"
                aria-label={j.title + ' 선택'}
                checked={chosen.includes(j.id)}
                disabled={j.state !== 'PASSED' || busy}
                onChange={(e) =>
                  change(
                    e.target.checked
                      ? [...chosen, j.id]
                      : chosen.filter((id) => id !== j.id),
                  )
                }
              />
            )}
            <button
              type="button"
              className={styles.title}
              onClick={() => void open(j.id)}
            >
              {j.title}
              <small>
                v{j.revision} ·{' '}
                {new Date(j.created).toLocaleDateString('ko-KR')}{' '}
                {describe(j.error)}
              </small>
            </button>
            <span
              className={styles.badge}
              data-ok={['PASSED', 'PUBLISHED'].includes(j.state)}
            >
              {stages[j.state] || j.state}
            </span>
            {j.state === 'UPLOAD_FAILED' ? (
              <Button
                size="small"
                disabled={busy || h.stopped}
                onClick={() =>
                  void submit(
                    [{ action: 'retry', key: crypto.randomUUID(), id: j.id }],
                    '같은 자료로 다시 준비합니다.',
                  )
                }
              >
                업로드 재시도
              </Button>
            ) : (
              <Button size="small" onClick={() => void open(j.id)}>
                상세 보기
              </Button>
            )}
          </div>
        ))}
      </section>
      {detail && (
        <DraftDialog
          key={detail.id}
          item={detail}
          enabled={online}
          close={() => {
            activeDetail.current = '';
            setDetail(undefined);
          }}
          revise={(action) =>
            void submit([action], '수정본을 저장하고 검수를 요청했어요.')
          }
        />
      )}
    </div>
  );
}

function DraftDialog({
  item,
  enabled,
  close,
  revise,
}: {
  item: GenerationDetail;
  enabled: boolean;
  close: () => void;
  revise: (action: GenerationAction) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [edit, setEdit] = useState(false);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const { draft: d, report: r } = item;
  const c = d?.candidate,
    a = d?.instructor;
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!c || !a) return;
    const data = new FormData(event.currentTarget);
    const value = (name: string) => String(data.get(name) ?? '').trim();
    const lines = (name: string) => [0, 1, 2].map((i) => value(name + i));
    revise({
      action: 'revise',
      key: crypto.randomUUID(),
      id: item.id,
      changes: {
        title: value('title'),
        background: value('background'),
        example: value('example'),
        submission: value('submission'),
        questions: lines('q'),
        interview: lines('i'),
        rubric: lines('r'),
        materials: c.materials,
        requirements: c.rules[0] || '',
      },
    });
  }
  function field(
    name: string,
    text: string,
    label: string,
    max = 1600,
    locked = false,
  ) {
    return (
      <label key={name}>
        <b>{label}</b>
        {edit && !locked ? (
          <textarea
            name={name}
            required
            minLength={2}
            maxLength={max}
            defaultValue={text}
          />
        ) : (
          <span>
            {text}
            {edit && <input type="hidden" name={name} value={text} />}
          </span>
        )}
      </label>
    );
  }
  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      onClose={close}
      aria-label="초안 상세"
    >
      <div className={styles.row}>
        <h2 className="title-section">
          {stages[item.state]} · v{item.revision}
        </h2>
        <Button size="small" onClick={close}>
          닫기
        </Button>
      </div>
      <p>{item.prompt}</p>
      {item.error && <p role="alert">{describe(item.error)}</p>}
      {c && a && (
        <form onSubmit={save}>
          <p>
            {c.level} · {c.minutes}분 · 응시자에게 보이는 내용
          </p>
          {field('title', c.title, '제목', 60)}
          {field('background', c.background, '업무 상황', 1000)}
          <b>판단 기준</b>
          {c.rules.map((rule) => (
            <p key={rule}>{rule}</p>
          ))}
          {c.materials && <p>{c.materials}</p>}
          {!!c.columns.length && (
            <div className={styles.table}>
              <table>
                <thead>
                  <tr>
                    {c.columns.map((name) => (
                      <th key={name}>{name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {c.rows.map((row, i) => (
                    <tr key={i}>
                      {row.map((v, j) => (
                        <td key={j}>{v}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {c.questions.map((text, i) =>
            field('q' + i, text, '과제 ' + (i + 1), 1600, true),
          )}
          {field('submission', c.submission, '제출 방법')}
          <h3>관리자 전용 · 채점 자료</h3>
          <pre>{JSON.stringify(a.answer, null, 2)}</pre>
          {field('example', a.example, '풀이 근거')}
          {a.rubric.map(([name, points, text], i) =>
            field('r' + i, text, name + ' · ' + points + '점'),
          )}
          {a.interview.map((text, i) =>
            field('i' + i, text, '이해도 질문 ' + (i + 1)),
          )}
          {r && (
            <>
              <h3>검수 결과</h3>
              <p>
                {r.duplicate.status === 'CLEAR'
                  ? '중복 의심 없음'
                  : '중복 여부 확인 필요'}{' '}
                · {r.review?.explanation}
              </p>
              {r.duplicate.matches.map((m) => (
                <p key={m.id}>
                  {m.id} · {m.reason} · 유사도 {m.score}% ·{' '}
                  {m.common || m.shared.join(', ')}
                </p>
              ))}
              {[...r.issues, ...(r.review?.issues || [])].map((s, i) => (
                <p key={i}>{s}</p>
              ))}
            </>
          )}
          {!!d.trace.length && (
            <details>
              <summary>실행한 MCP 도구 {d.trace.length}개</summary>
              <p>{d.trace.map((t) => t.name).join(' · ')}</p>
            </details>
          )}
          {['PASSED', 'HOLD'].includes(item.state) && (
            <div className={styles.row}>
              {edit ? (
                <>
                  <Button onClick={() => setEdit(false)}>수정 취소</Button>
                  <Button variant="primary" disabled={!enabled} type="submit">
                    새 버전 저장 및 재검수
                  </Button>
                </>
              ) : (
                <Button
                  disabled={!enabled}
                  onClick={(e) => {
                    e.preventDefault();
                    setEdit(true);
                  }}
                >
                  수정·재검수
                </Button>
              )}
            </div>
          )}
        </form>
      )}
    </dialog>
  );
}
