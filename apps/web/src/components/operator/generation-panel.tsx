'use client';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  type AssessmentType,
  generationCatalogQuery,
  generationDashboard,
  generationDeleteState,
  generationDetail,
  generationKinds,
  type GenerationAction,
  type GenerationDashboard,
  type GenerationDetail,
} from '@project-c/contracts';
import {
  BookOpenCheck,
  BriefcaseBusiness,
  Files,
  Check,
  Download,
  Search,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { initialCatalog, type CatalogFilter } from './generation-catalog';
import {
  loadTrial,
  trialExample,
  trialRequest,
  trialScope,
} from './generation-trial';
import { sendJson } from '@/lib/send-json';
import { Button } from '@/components/ui/button';
import styles from './generation-panel.module.css';

const path = '/admin/generation';
const ASSESSMENTS = {
  knowledge: {
    name: 'AI 지식평가',
    format: '4지선다 3문항',
    description: 'AI 개념과 개발 상황에서의 판단을 평가해요.',
    example:
      '상담 챗봇의 최신 문서 검색과 답변 품질 평가, 데이터 분리를 묻는 개발자용 문제',
    icon: BookOpenCheck,
  },
  application: {
    name: 'AI 활용평가',
    format: '객관식 1 + 주관식 2',
    description:
      '초급은 단답형, 중급부터는 지침과 정정 이력을 대조하고 판단 근거를 서술해요.',
    example:
      '배송 지연 수치와 지원 기준을 대조해 인력을 배정하고, 정정된 자료로 결정을 재검토하는 문제',
    icon: Files,
  },
  professional: {
    name: 'AI 전문평가',
    format: '실무 과제 3단계',
    description: '여러 자료를 분석하거나 직접 구현해요.',
    example:
      '결제 요청이 중복되어도 한 번만 처리되는 API를 구현하고 예외를 검증하는 과제',
    icon: BriefcaseBusiness,
  },
} as const;
const TYPES = ['knowledge', 'application', 'professional'] as const;
const FILE_TYPES = {
  'brief.pdf': 'application/pdf',
  'evidence.png': 'image/png',
  'ledger.xlsx':
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'events.txt': 'text/plain',
};
const stages: Record<string, string> = {
  PREVIEW: '예시 초안',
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
  NETWORK: 'RAON에 연결되지 않아 작업이 중단됐어요.',
  NO_KEY: '출제 서버에 RAON 키가 없어요.',
  PROVIDER: 'RAON이 요청을 처리하지 못했어요.',
  TOOL: 'RAON의 출제 도구 선택을 확인하지 못했어요.',
  SENSITIVE: '개인정보나 인증 정보가 포함된 요청은 처리할 수 없어요.',
  LIMIT: '모델 사용 한도 초과',
  BUDGET: '오늘의 출제 한도 초과',
  AUTH: 'RAON 인증 확인 필요',
  TIMEOUT: 'RAON 응답 시간이 초과됐어요.',
  INTERRUPTED: '이전 작업이 중단됐습니다.',
  FORMAT: 'RAON 응답이 요청한 형식과 달라 결과를 읽지 못했어요.',
  REVIEW_LENGTH: '검수 응답이 길이 제한을 넘어 중간에 잘렸어요.',
  REVIEW_JSON: '검수 응답을 JSON으로 읽지 못했어요.',
  REVIEW_SCHEMA: '검수 응답의 필수 항목이나 값 형식이 맞지 않아요.',
  REVIEW_INCOMPLETE: 'RAON이 검수 응답을 끝까지 보내지 못했어요.',
  STALE: '공개 목록이 바뀌었습니다. 다시 검수해 주세요.',
  REVOKED: '원본 재사용 동의가 유효하지 않습니다.',
  STOPPED: '출제 중지',
  PACKAGE: '공개 파일 형식을 확인해 주세요.',
};
type Job = GenerationDashboard['jobs'][number];
function canUpload(job: Job) {
  return job.state === 'PASSED' && job.manageable !== false;
}
type PanelAction =
  | GenerationAction
  | (Omit<Extract<GenerationAction, { action: 'create' }>, 'action'> & {
      action: 'example';
    });
const progressStages = {
  select: 'MCP 도구 선택 중',
  generate: 'RAON 출제 중',
  check: '자료 검산·중복 확인 중',
  review: 'RAON 검수 중',
};
function jobLabel(job: Job, preview: boolean) {
  if (job.previewStage && isPending(job.state))
    return progressStages[job.previewStage];
  if (preview && job.state === 'PUBLISHED') return '미리보기 업로드';
  if (preview && job.previewSource !== 'raon') {
    if (job.state === 'PASSED') return '예시 초안';
    return '예시 · ' + (stages[job.state] ?? job.state);
  }
  return job.state === 'PUBLISHED' ? '공개 중' : stages[job.state] || job.state;
}
function describe(code: string | null) {
  return code ? (failures[code] ?? '작업을 완료하지 못했습니다. ' + code) : '';
}
function isPending(state: string) {
  return ['QUEUED', 'RUNNING', 'REVIEW'].includes(state);
}
const repairResponse = generationDetail.pick({ id: true });
type DeleteTarget = Pick<
  Extract<GenerationAction, { action: 'delete' }>,
  'id' | 'state'
> & {
  title: string;
};

function deleteState(state: string, preview = false) {
  return generationDeleteState.safeParse(
    preview && state === 'PREVIEW' ? 'PASSED' : state,
  ).data;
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
export function GenerationPanel({
  preview = false,
}: {
  readonly preview?: boolean;
}) {
  // 공용 테스트 관리자와 로컬 미리보기(health.preview)의 데이터 경로는 다르다.
  const trial = preview;
  const [assessment, setAssessment] = useState<AssessmentType>('knowledge');
  const [legacy, setLegacy] = useState(false);
  const [audit, setAudit] = useState(true);
  const withFiles = assessment === 'professional' && audit;
  const topicExample = withFiles
    ? '월말 반품 원장과 승인 내역에서 보고서 오류를 찾아 정정본을 제출하는 과제'
    : ASSESSMENTS[assessment].example;
  const [data, setData] = useState<GenerationDashboard>();
  const [detail, setDetail] = useState<GenerationDetail>();
  const [chosen, setChosen] = useState<string[]>([]);
  const [filter, setFilter] = useState<CatalogFilter>(initialCatalog);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>();
  const [references, setReferences] = useState<string[]>([]);
  const [retry, setRetry] = useState<PanelAction>();
  const inFlight = useRef(false);
  const lastRead = useRef(0);
  const activeDetail = useRef('');
  const lastDetailRead = useRef(0);
  const pendingId = detail && isPending(detail.state) ? detail.id : null;
  const refresh = useCallback(async () => {
    const n = ++lastRead.current;
    try {
      const params = new URLSearchParams({
        ...filter,
        q: filter.q.trim(),
        page: String(filter.page),
      });
      const next = trial
        ? await loadTrial(params)
        : generationDashboard.parse(await load('?' + params.toString()));
      if (!next.catalog)
        throw Error(
          '문제 목록을 불러오지 못했어요. 잠시 후 다시 연결해 주세요.',
        );
      if (n !== lastRead.current) return;
      setData(next);
      setFailure('');
      setChosen((prev) =>
        prev.filter((id) => next.jobs.some((j) => j.id === id && canUpload(j))),
      );
    } catch (e) {
      if (n === lastRead.current)
        setFailure(
          e instanceof Error && e.name === 'Error'
            ? e.message
            : '출제 서버 응답을 확인해 주세요.',
        );
    } finally {
      if (n === lastRead.current) setLoading(false);
    }
  }, [trial, filter]);
  const open = useCallback(
    async (id: string) => {
      const request = ++lastDetailRead.current;
      activeDetail.current = id;
      try {
        let result: unknown;
        if (!trial) result = await load('/' + id);
        else {
          const response = await trialRequest(trialScope(), '/' + id);
          if (!response.ok) throw Error();
          result = await response.json();
        }
        const d = generationDetail.parse(result);
        if (d.canInspect === false) throw Error();
        if (activeDetail.current === id && lastDetailRead.current === request) {
          setDetail(d);
        }
      } catch {
        if (activeDetail.current === id && lastDetailRead.current === request) {
          setMessage('초안을 열지 못했습니다. 목록을 다시 확인해 주세요.');
        }
      }
    },
    [trial],
  );
  useEffect(() => {
    const task = setTimeout(() => void refresh(), filter.q ? 230 : 0);
    return () => clearTimeout(task);
  }, [refresh, filter.q]);
  const monitoring =
    !!pendingId ||
    data?.jobs.some(
      (job) => isPending(job.state) && job.previewSource === 'raon',
    );
  useEffect(() => {
    if (trial && !data?.health.trialRaon) return;
    const timer = setInterval(
      () => {
        if (document.hidden) return;
        void refresh();
        // 작업 중인 버전만 다시 읽어 직접 편집 중인 내용은 유지한다.
        if (pendingId && activeDetail.current === pendingId) {
          void open(pendingId);
        }
      },
      monitoring ? 2000 : 7000,
    );
    return () => clearInterval(timer);
  }, [refresh, open, pendingId, trial, data?.health.trialRaon, monitoring]);
  async function send(request: PanelAction) {
    const example = request.action === 'example';
    const action: GenerationAction =
      request.action === 'example' ? { ...request, action: 'create' } : request;
    const localRaon =
      !example && action.action === 'create' && data?.health.preview && !trial;
    if (example && !data?.health.preview)
      throw Error('예시 생성은 미리보기에서만 가능해요.');
    if (trial && !data?.health.trialRaon)
      throw Error('테스트 출제를 사용할 수 없어요.');
    if (localRaon && !data?.health.localRaon)
      throw Error('로컬 RAON 연결 설정을 확인하세요.');
    const res = trial
      ? await trialRequest(trialScope(), '', action).catch(() => null)
      : await sendJson('POST', localRaon ? path + '/raon' : path, action);
    if (!res) {
      setRetry(request);
      throw Error(
        '응답을 확인하지 못했어요. 같은 요청으로 다시 확인해 주세요.',
      );
    }
    if (res.status === 429)
      throw Error('오늘의 테스트 출제 한도를 모두 사용했어요.');
    if (res.status === 409 && action.action === 'create')
      throw Error(
        '진행 중인 출제가 있거나 요청 내용이 달라졌어요. 잠시 후 목록을 확인해 주세요.',
      );
    if (action.action === 'delete' && !res.ok && res.status !== 401) {
      throw Error(
        res.status === 409
          ? '문제 상태가 바뀌어 삭제하지 않았어요. 목록에서 다시 확인해 주세요.'
          : '문제를 삭제하지 못했어요. 목록과 관리자 권한을 확인해 주세요.',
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
    if (action.action === 'repair') {
      const result = repairResponse.safeParse(
        await res.json().catch(() => null),
      );
      if (!result.success) {
        setRetry(action);
        throw Error(
          '수정본 번호를 받지 못했어요. 같은 요청으로 다시 확인해 주세요.',
        );
      }
      return result.data.id;
    }
  }
  async function submit(actions: PanelAction[], done: string) {
    if (inFlight.current) return;
    // 삭제 응답이 끊기면 같은 키로 처리 결과를 확인할 때까지 요청을 보관한다.
    if (retry?.action === 'delete' && actions[0]?.key !== retry.key) return;
    inFlight.current = true;
    setBusy(true);
    setMessage('');
    setRetry(undefined);
    let count = 0;
    let refreshCurrent = true;
    let repairId: string | undefined;
    try {
      for (const a of actions) {
        repairId = await send(a);
        count++;
      }
      setMessage(done);
      const created = actions[0];
      if (created?.action === 'delete') {
        setChosen((ids) => ids.filter((id) => id !== created.id));
        setData(
          (previous) =>
            previous && {
              ...previous,
              jobs: previous.jobs.filter((job) => job.id !== created.id),
            },
        );
        return;
      }
      if (created?.action === 'settings') return;
      const followRepair = !detail || activeDetail.current === detail.id;
      activeDetail.current = '';
      setDetail(undefined);
      // 이전 탭의 늦은 응답이 새 초안을 가리지 않도록 새 필터에서 한 번만 조회한다.
      refreshCurrent = false;
      lastRead.current++;
      setLoading(true);
      setChosen([]);
      setFilter({
        ...initialCatalog,
        view:
          data?.health.preview && created?.action === 'publish'
            ? 'public'
            : 'draft',
      });
      if (repairId && followRepair) {
        await open(repairId);
      } else if (
        (data?.health.preview || trial) &&
        (created?.action === 'create' || created?.action === 'example')
      ) {
        await open(created.key);
      }
    } catch (e) {
      if (actions[0]?.action === 'repair') {
        activeDetail.current = '';
        setDetail(undefined);
      }
      setMessage(
        (count ? count + '건 접수. ' : '') +
          (e instanceof Error ? e.message : '처리 실패'),
      );
    } finally {
      setConfirm(false);
      setDeleteTarget(undefined);
      if (refreshCurrent) await refresh();
      inFlight.current = false;
      setBusy(false);
    }
  }
  function generate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const example =
      e.nativeEvent instanceof SubmitEvent &&
      e.nativeEvent.submitter?.getAttribute('name') === 'example';
    if (
      (data?.health.preview || trial) &&
      !example &&
      !(
        e.nativeEvent instanceof SubmitEvent &&
        e.nativeEvent.submitter?.getAttribute('name') === 'raon'
      )
    )
      return;
    const prompt = example
      ? topicExample
      : String(f.get('prompt') ?? '').trim();
    if (prompt.length < 2) {
      setMessage('주제를 두 글자 이상 입력하세요.');
      return;
    }
    const level = f.get('level');
    if (trial && example) {
      const item = trialExample({
        action: 'create',
        key: crypto.randomUUID(),
        prompt,
        level: level === '초급' || level === '고급' ? level : '중급',
        kind: withFiles ? 'audit' : 'auto',
        assessment,
        ids: [],
      });
      activeDetail.current = item.id;
      setDetail(item);
      return;
    }
    void submit(
      [
        {
          action: example ? 'example' : 'create',
          key: crypto.randomUUID(),
          prompt,
          level: level === '초급' || level === '고급' ? level : '중급',
          kind: legacy ? String(f.get('kind')) : withFiles ? 'audit' : 'auto',
          assessment: legacy ? undefined : assessment,
          ids: references,
        },
      ],
      example
        ? '임시 저장함에 예시를 추가했어요. RAON은 호출하지 않았어요.'
        : '출제를 요청했어요. 임시 저장함에서 진행 상황을 확인하세요.',
    );
  }
  if (!data?.catalog)
    return (
      <div className={styles.notice} role="status">
        {failure || '출제 상태를 확인하고 있어요.'}{' '}
        {failure && <Button onClick={() => void refresh()}>다시 연결</Button>}
      </div>
    );
  const { health: h, jobs, sources, catalog } = data;
  const { view: tab } = filter;
  const filtered = !!filter.q.trim() || filter.assessment !== 'all';
  const lastPage = Math.ceil(catalog.total / catalog.pageSize);
  const online = h.online && !h.stopped && !busy && !failure;
  const canAssess = h.preview || h.assessmentReady;
  const canUseRaon = !h.preview || h.localRaon || h.trialRaon;
  const list = (loading || failure ? [] : jobs).map((job) => ({
    ...job,
    deleteState:
      job.manageable === false ? undefined : deleteState(job.state, h.preview),
  }));
  function filterBy(change: Partial<CatalogFilter>) {
    // 이전 응답과 새 검색 조건이 섞여 잘못된 문제를 조작하지 않게 한다.
    lastRead.current++;
    setChosen([]);
    setConfirm(false);
    setLoading(true);
    setFilter((current) => ({ ...current, page: 1, ...change }));
    if (change.page)
      document
        .getElementById('problem-catalog')
        ?.scrollIntoView({ block: 'start' });
  }
  const canDelete =
    deleteTarget &&
    list.some(
      (job) =>
        job.id === deleteTarget.id &&
        job.deleteState === deleteTarget.state &&
        job.title === deleteTarget.title,
    );
  const ready = list.filter(canUpload);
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
          <strong>출제 설정</strong>
          <span
            className={styles.meta}
            data-ready={h.online && !h.stopped && (legacy || !!canAssess)}
          >
            {trial ? (
              <>
                {h.stopped
                  ? '출제 중지'
                  : h.online
                    ? 'RAON 연결 준비됨'
                    : '워커 대기 중'}{' '}
                · 오늘 {h.calls} / {h.limit}건
              </>
            ) : h.preview ? (
              h.localRaon ? (
                '로컬 출제 · RAON 키 설정됨'
              ) : (
                '예시 전용 · RAON 미연결'
              )
            ) : (
              <>
                {h.stopped
                  ? '중지됨'
                  : !legacy && !canAssess
                    ? '평가 유형 워커 연결 대기 중'
                    : h.online
                      ? 'RAON 연결 준비됨'
                      : '워커 대기 중'}{' '}
                · 오늘 {h.calls} / {h.limit}회 · 비교 대상 {h.indexed}개
              </>
            )}
          </span>
        </div>
        {!legacy && (
          <fieldset className={styles.types}>
            <legend className="visually-hidden">평가 유형</legend>
            {TYPES.map((key) => {
              const {
                name,
                format,
                description,
                icon: Icon,
              } = ASSESSMENTS[key];
              return (
                <label key={key} className={styles.type}>
                  <input
                    type="radio"
                    name="assessment"
                    value={key}
                    checked={assessment === key}
                    onChange={() => setAssessment(key)}
                  />
                  <span className={styles.symbol}>
                    <Icon size={21} aria-hidden="true" />
                  </span>
                  <span className={styles.typeTitle}>{name}</span>
                  <span className={styles.marker}>
                    <Check size={13} strokeWidth={3} aria-hidden="true" />
                  </span>
                  <span className={styles.format}>{format}</span>
                  <span className={styles.description}>{description}</span>
                </label>
              );
            })}
          </fieldset>
        )}
        {!legacy && assessment === 'professional' && (
          <div className={styles.subtype}>
            <div
              className={styles.tabs}
              role="group"
              aria-label="전문평가 출제 방식"
            >
              <button
                type="button"
                aria-pressed={audit}
                onClick={() => setAudit(true)}
              >
                자료 분석형
              </button>
              <button
                type="button"
                aria-pressed={!audit}
                onClick={() => setAudit(false)}
              >
                개발·구현형
              </button>
            </div>
            <span className={styles.meta}>
              {audit
                ? '엑셀 원장 · PDF 기준서 · PNG 집계표 · TXT 변경 기록'
                : '요구사항 · 원본 사례 · 결과물 및 테스트'}
            </span>
          </div>
        )}
        <div className={styles.row}>
          <label className={styles.topic} htmlFor="generation-topic">
            출제 주제
          </label>
          {!h.preview && !trial && (
            <button
              type="button"
              className={styles.switchMode}
              onClick={() => setLegacy(!legacy)}
            >
              {legacy ? '평가 유형으로 출제' : '기존 업무 유형으로 출제'}
            </button>
          )}
        </div>
        <textarea
          id="generation-topic"
          name="prompt"
          required
          minLength={2}
          maxLength={7000}
          rows={3}
          aria-label="출제 주제"
          placeholder={
            legacy
              ? '예) 주문 기록에서 누락된 환불을 찾는 문제'
              : '예) ' + topicExample
          }
        />
        <div className={styles.row}>
          {legacy && (
            <select name="kind" aria-label="출제 유형">
              {Object.entries(generationKinds).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          )}
          <select name="level" defaultValue="중급" aria-label="난이도">
            <option value="초급">초급 · 60분</option>
            <option value="중급">중급 · 90분</option>
            <option value="고급">고급 · 120분</option>
          </select>
          <span className={styles.meta}>
            {trial
              ? '입력한 주제가 RAON에 전송돼요. 개인정보와 비밀키는 제외하세요.'
              : h.preview
                ? canUseRaon
                  ? '예시 생성은 정해진 주제를 사용해요. 직접 입력한 주제로 출제하면 RAON에 최대 3회 요청해요.'
                  : '예시는 고정된 주제로 만들며 RAON 검수를 거치지 않아요.'
                : '주제는 RAON에 전송됩니다. 개인정보와 비밀키는 제외하세요.'}
          </span>
          {(h.preview || trial) && (
            <Button
              type="submit"
              name="example"
              formNoValidate
              disabled={busy || !!retry || !!failure}
            >
              예시 생성
            </Button>
          )}
          <Button
            type="submit"
            name="raon"
            variant="primary"
            disabled={
              !canUseRaon ||
              !online ||
              (h.trialRaon && !!h.fault) ||
              !!retry ||
              (!legacy && !canAssess) ||
              (h.trialRaon && h.calls >= h.limit)
            }
          >
            {busy ? '처리 중…' : 'RAON으로 생성·검수'}
          </Button>
        </div>
        {(h.preview || trial) && (
          <p className={styles.scope}>
            {trial
              ? '테스트 관리자 · 기존 RAON 평가 문제의 업로드와 삭제도 서버에 반영돼요. 상세 내용은 이 탭에서 만든 문제만 볼 수 있어요. 출제는 계정 전체에서 동시에 1건, 하루 5건까지 가능해요. 예시는 저장되지 않아요.'
              : '이 PC에만 초안을 보관해요. 중복 검사는 로컬 목록을 기준으로 하며 실제 서버에는 공개되지 않아요.'}
          </p>
        )}
        {!h.preview && !trial && (
          <details>
            <summary>
              참고 원본 및 자동화 ·{' '}
              {sources.filter((s) => s.state === 'SELECTED').length} / 5개 선정
              · 자동 출제 {h.automatic ? '켜짐' : '꺼짐'}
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
                disabled={busy || h.stopped || !!retry}
                onClick={() =>
                  settings({ automatic: !h.automatic, publishing: false })
                }
              >
                자동 출제 {h.automatic ? '끄기' : '켜기'}
              </Button>
              <Button
                disabled={
                  busy ||
                  h.stopped ||
                  !h.automatic ||
                  !h.validated.length ||
                  !!retry
                }
                onClick={() => settings({ publishing: !h.publishing })}
              >
                자동 공개 {h.publishing ? '끄기' : '켜기'}
              </Button>
              <Button
                disabled={busy || !!retry}
                onClick={() =>
                  settings({ stopped: !h.stopped, publishing: false })
                }
              >
                {h.stopped ? '출제 재개' : '출제·업로드 중지'}
              </Button>
            </div>
            {!h.validated.length && <p>자동 공개를 허용한 유형이 없습니다.</p>}
          </details>
        )}
      </form>
      {(message || failure || h.fault) && (
        <div className={styles.notice} role="status">
          {failure || message || describe(h.fault)}{' '}
          {failure && (
            <Button disabled={busy || loading} onClick={() => void refresh()}>
              다시 연결
            </Button>
          )}
          {retry && (
            <Button
              onClick={() => void submit([retry], '접수 여부를 확인했어요.')}
            >
              {retry.action === 'delete'
                ? '같은 삭제 요청 확인'
                : '같은 요청 확인'}
            </Button>
          )}
        </div>
      )}
      <section
        id="problem-catalog"
        className={styles.archive}
        aria-label="생성한 문제"
        aria-busy={loading}
      >
        <div className={styles.catalogTools}>
          <div className={styles.tabs} role="group" aria-label="문제 상태">
            {(
              [
                ['draft', '임시 저장함'],
                ['public', '업로드 완료'],
                ['all', '문제 목록'],
              ] as const
            ).map(([id, title]) => (
              <button
                key={id}
                type="button"
                disabled={busy}
                aria-pressed={tab === id}
                onClick={() => {
                  if (tab !== id) filterBy({ view: id });
                }}
              >
                {title} <span>{catalog[id].toLocaleString('ko-KR')}</span>
              </button>
            ))}
          </div>
          <div className={styles.filters}>
            <select
              aria-label="평가 유형 필터"
              value={filter.assessment}
              disabled={busy}
              onChange={(e) =>
                filterBy({
                  assessment: generationCatalogQuery.shape.assessment.parse(
                    e.target.value,
                  ),
                })
              }
            >
              <option value="all">전체 유형</option>
              {TYPES.map((id) => (
                <option key={id} value={id}>
                  {ASSESSMENTS[id].name}
                </option>
              ))}
              <option value="other">기타 과제</option>
            </select>
            <label className={styles.search}>
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                placeholder="문제 제목 검색"
                aria-label="문제 검색"
                maxLength={120}
                value={filter.q}
                disabled={busy}
                onChange={(e) => filterBy({ q: e.target.value })}
              />
            </label>
          </div>
        </div>
        <div className={styles.selectionBar}>
          <span className={styles.meta} role="status">
            {failure
              ? '목록을 확인할 수 없어요.'
              : loading
                ? '문제를 찾고 있어요.'
                : (filtered ? '검색 결과 ' : '') +
                  catalog.total.toLocaleString('ko-KR') +
                  '개 · 최신순'}
          </span>
          {tab === 'draft' && (
            <Button
              variant="primary"
              size="small"
              disabled={
                busy ||
                loading ||
                !chosen.length ||
                h.stopped ||
                !!failure ||
                !!retry
              }
              onClick={() => setConfirm(true)}
            >
              {h.preview ? '업로드 미리보기' : '문제 업로드'}
              {chosen.length ? ' · ' + chosen.length : ''}
            </Button>
          )}
        </div>
        {confirm && (
          <div className={styles.notice}>
            <strong>
              {h.preview
                ? `미리보기 문제 ${chosen.length}개를 ‘업로드 완료’로 옮길까요?`
                : `${chosen.length}개를 공개 목록에 올릴까요?`}
            </strong>
            {h.preview && <p>실제 문제 목록에는 공개되지 않아요.</p>}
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
                    h.preview
                      ? '미리보기에서 업로드를 완료했어요.'
                      : '업로드를 접수했어요. 자료 검증이 끝나면 목록에 표시됩니다.',
                  )
                }
              >
                {h.preview ? '미리보기로 옮기기' : '공개하기'}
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
            이 페이지의 {h.preview ? '미리보기 문제' : '검수 통과 문제'}{' '}
            {ready.length}개 전체 선택
          </label>
        )}
        {!loading && !failure && !list.length && (
          <div className={styles.empty}>
            <strong>
              {filtered ? '조건에 맞는 문제가 없어요.' : '아직 문제가 없어요.'}
            </strong>
            {filtered && (
              <Button
                size="small"
                onClick={() => filterBy({ assessment: 'all', q: '' })}
              >
                필터 초기화
              </Button>
            )}
          </div>
        )}
        {list.some((job) => job.manageable !== false && !job.deleteState) && (
          <p className={styles.meta} id="generation-delete-help">
            생성·검수·업로드가 진행 중인 문제는 작업이 끝난 뒤 삭제할 수 있어요.
          </p>
        )}
        {list.map((j) => (
          <div className={styles.item} key={j.id}>
            {tab === 'draft' && (
              <input
                type="checkbox"
                aria-label={j.title + ' 선택'}
                checked={chosen.includes(j.id)}
                disabled={!canUpload(j) || busy}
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
              disabled={j.canInspect === false}
              onClick={() => void open(j.id)}
            >
              {j.title}
              <small>
                {h.preview &&
                  (j.previewSource === 'raon' ? 'RAON · ' : '예시 · ')}
                {j.assessment ? ASSESSMENTS[j.assessment].name : '기타 과제'} ·
                {j.canInspect !== false && <>v{j.revision} · </>}
                {new Date(j.created).toLocaleDateString('ko-KR')}{' '}
                {j.canInspect !== false && describe(j.error)}
              </small>
            </button>
            <span
              className={styles.badge}
              data-ok={['PASSED', 'PUBLISHED'].includes(j.state)}
            >
              {jobLabel(j, !!h.preview)}
            </span>
            <div className={styles.itemActions}>
              {j.state === 'UPLOAD_FAILED' && j.manageable !== false ? (
                <Button
                  size="small"
                  disabled={busy || h.stopped || !!retry}
                  onClick={() =>
                    void submit(
                      [{ action: 'retry', key: crypto.randomUUID(), id: j.id }],
                      '같은 자료로 다시 준비합니다.',
                    )
                  }
                >
                  업로드 재시도
                </Button>
              ) : j.canInspect !== false ? (
                <Button size="small" onClick={() => void open(j.id)}>
                  상세 보기
                </Button>
              ) : (
                <span className={styles.meta}>
                  {j.manageable ? '상세 비공개' : '목록만 보기'}
                </span>
              )}
              {j.manageable !== false && (
                <Button
                  size="small"
                  className={styles.deleteButton}
                  aria-label={j.title + ' 삭제'}
                  aria-haspopup="dialog"
                  aria-describedby={
                    j.deleteState ? undefined : 'generation-delete-help'
                  }
                  disabled={!j.deleteState || busy || !!retry || !!failure}
                  onClick={() => {
                    if (!j.deleteState) return;
                    activeDetail.current = '';
                    setConfirm(false);
                    setDeleteTarget({
                      id: j.id,
                      title: j.title,
                      state: j.deleteState,
                    });
                  }}
                >
                  <Trash2 size={14} aria-hidden="true" />
                  삭제
                </Button>
              )}
            </div>
          </div>
        ))}
        {!loading && !failure && lastPage > 1 && (
          <nav className={styles.pages} aria-label="문제 목록 페이지">
            <button
              type="button"
              aria-label="이전 페이지"
              disabled={busy || catalog.page === 1}
              onClick={() => filterBy({ page: catalog.page - 1 })}
            >
              <ChevronLeft size={16} />
            </button>
            {Array.from(
              { length: Math.min(5, lastPage) },
              (_, i) =>
                Math.max(1, Math.min(catalog.page - 2, lastPage - 4)) + i,
            ).map((num) => (
              <button
                key={num}
                type="button"
                disabled={busy}
                aria-label={num + '페이지'}
                aria-current={num === catalog.page ? 'page' : undefined}
                onClick={() => {
                  if (num !== catalog.page) filterBy({ page: num });
                }}
              >
                {num}
              </button>
            ))}
            <button
              type="button"
              aria-label="다음 페이지"
              disabled={busy || catalog.page === lastPage}
              onClick={() => filterBy({ page: catalog.page + 1 })}
            >
              <ChevronRight size={16} />
            </button>
          </nav>
        )}
      </section>
      {deleteTarget && (
        <DeleteDialog
          target={deleteTarget}
          preview={!!h.preview}
          busy={busy}
          canDelete={!!canDelete && !failure}
          close={() => setDeleteTarget(undefined)}
          confirm={() => {
            if (!canDelete || failure) return;
            void submit(
              [
                {
                  action: 'delete',
                  key: crypto.randomUUID(),
                  id: deleteTarget.id,
                  state: deleteTarget.state,
                },
              ],
              h.preview
                ? '테스트 목록에서 문제를 삭제했어요.'
                : deleteTarget.state === 'PUBLISHED'
                  ? '공개 문제 목록에서 내렸어요. 기존 응시와 기록은 유지돼요.'
                  : '임시 저장함에서 삭제했어요.',
            );
          }}
        />
      )}
      {detail && (
        <DraftDialog
          key={detail.id}
          item={detail}
          enabled={online && !retry && (!detail.assessment || !!canAssess)}
          preview={!!h.preview || detail.previewSource === 'example'}
          trial={trial}
          repairReady={
            !!(detail.recoverReview ? h.reviewRecoveryReady : h.repairReady) &&
            h.online &&
            !h.stopped
          }
          close={() => {
            activeDetail.current = '';
            setDetail(undefined);
          }}
          revise={(action) =>
            void submit(
              [action],
              action.action === 'repair'
                ? h.preview
                  ? '예시 수정본을 만들었어요.'
                  : detail.recoverReview
                    ? '기존 초안의 검수를 다시 요청했어요. 검수 지적이 있을 때만 수정해요.'
                    : '자동 수정을 요청했어요. 임시 저장함에서 진행 상황을 확인할 수 있어요.'
                : '수정본을 저장하고 검수를 요청했어요.',
            )
          }
        />
      )}
    </div>
  );
}

interface DeleteDialogProps {
  target: DeleteTarget;
  preview: boolean;
  busy: boolean;
  canDelete: boolean;
  close: () => void;
  confirm: () => void;
}

function DeleteDialog({
  target,
  preview,
  busy,
  canDelete,
  close,
  confirm,
}: DeleteDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const published = target.state === 'PUBLISHED';
  useEffect(() => {
    dialogRef.current?.showModal();
    cancelRef.current?.focus();
  }, []);
  return (
    <dialog
      ref={dialogRef}
      className={`${styles.dialog} ${styles.deleteDialog}`}
      aria-labelledby="generation-delete-heading"
      aria-describedby="generation-delete-description"
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
      onClose={close}
    >
      <h2 className="title-dialog" id="generation-delete-heading">
        {published && preview
          ? '업로드한 미리보기를 삭제할까요?'
          : published
            ? '공개한 문제를 삭제할까요?'
            : '임시 저장함에서 삭제할까요?'}
      </h2>
      <div id="generation-delete-description">
        <strong>{target.title}</strong>
        <p>
          {published && preview
            ? '미리보기의 업로드 완료와 문제 목록에서 사라져요.'
            : published
              ? '공개 문제 목록과 업로드 완료 탭에서 내려가며 새 응시를 받지 않아요. 기존 응시와 제출 기록은 유지돼요.'
              : '이 초안은 임시 저장함에서 사라지고 더 이상 업로드할 수 없어요.'}
        </p>
        {preview && (
          <p>테스트 목록에서만 삭제하며 실제 공개 문제에는 영향이 없어요.</p>
        )}
      </div>
      {!canDelete && !busy && (
        <p role="alert">
          문제 상태를 확인할 수 없어요. 목록에서 다시 확인해 주세요.
        </p>
      )}
      <div className={styles.itemActions}>
        <Button
          ref={cancelRef}
          disabled={busy}
          onClick={() => dialogRef.current?.close()}
        >
          취소
        </Button>
        <Button
          variant="danger"
          disabled={busy || !canDelete}
          onClick={confirm}
        >
          {busy ? '삭제 중…' : '삭제하기'}
        </Button>
      </div>
    </dialog>
  );
}

const repairOutcomes = {
  CHECKING: '수정·재검수 중',
  PASSED: '검수 통과',
  HOLD: '검토 필요',
  INTERRUPTED: '수정 중단',
};

function draftStage(item: GenerationDetail, preview: boolean) {
  if (preview || item.previewStage) return jobLabel(item, preview);
  if (isPending(item.state)) {
    const queued = item.state === 'QUEUED';
    if (item.recoverReview && !item.report && !item.repairs?.length) {
      return queued ? '검수 재시도 대기 중' : '기존 초안 재검수 중';
    }
    if (item.parent && item.report) {
      return queued ? '자동 수정 대기 중' : '자동 수정 및 재검수 중';
    }
  }
  return stages[item.state];
}

interface DraftReviewProps {
  item: GenerationDetail;
  preview: boolean;
  enabled: boolean;
  repairReady: boolean;
  repair?: () => void;
}

function DraftReview({
  item,
  preview,
  enabled,
  repairReady,
  repair,
}: DraftReviewProps) {
  const pending = isPending(item.state);
  const held = item.state === 'HOLD' && !!item.draft;
  const { repairs = [], report, recoverReview } = item;
  const isRepairing = pending && item.parent && report;
  if (!pending && !held && !report && !repairs.length) {
    return null;
  }
  return (
    <section className={styles.review} aria-label="검수 결과">
      {pending && (
        <p role="status">
          {recoverReview &&
            !report &&
            !repairs.length &&
            '기존 초안을 먼저 검수하고 지적이 있을 때만 수정해요. '}
          {isRepairing && '현재는 직전 검수본을 보여드려요. '}
          작업이 끝나면 결과를 표시해요. 창을 닫아도 작업은 계속돼요.
        </p>
      )}
      {!pending && report && (
        <>
          <strong>검수 결과</strong>
          <p>
            {report.duplicate.status === 'CLEAR'
              ? '중복 의심 없음'
              : report.duplicate.status === 'UNCHECKED'
                ? '비교할 문제가 없어 검수를 보류했어요.'
                : '중복 여부 확인 필요'}
            {report.review?.explanation && ' · ' + report.review.explanation}
          </p>
          {report.duplicate.matches.map((match) => (
            <p key={match.id}>
              {match.id} · {match.reason} · 유사도 {match.score}% ·{' '}
              {match.common || match.shared.join(', ')}
            </p>
          ))}
          {[...report.issues, ...(report.review?.issues ?? [])].map(
            (issue, i) => (
              <p key={i}>{issue}</p>
            ),
          )}
        </>
      )}
      {repairs.map(({ round, cause, evidence, plan, outcome }) => (
        <div key={round} className={styles.analysis}>
          <strong>
            {preview ? 'RAON 분석 예시' : 'RAON 분석'} · {round}차
          </strong>
          <span className={styles.badge} data-ok={outcome === 'PASSED'}>
            {repairOutcomes[outcome]}
          </span>
          <dl>
            <dt>원인</dt>
            <dd>{cause}</dd>
            <dt>근거</dt>
            <dd>{evidence}</dd>
            <dt>수정 방안</dt>
            <dd>{plan}</dd>
          </dl>
        </div>
      ))}
      {(repairs.length > 0 || recoverReview) && item.state === 'PASSED' && (
        <p>
          {preview
            ? '예시 검수를 통과했어요. 실제로 공개되지는 않아요.'
            : repairs.length
              ? '수정본을 확인한 뒤 임시 저장함에서 직접 업로드해 주세요.'
              : '기존 초안 그대로 검수를 통과했어요. 임시 저장함에서 직접 업로드해 주세요.'}
        </p>
      )}
      {held &&
        repair &&
        (item.canRepair ? (
          <div className={styles.repair}>
            <p>
              {!recoverReview &&
                item.error &&
                '마지막으로 검수한 초안과 지적 사항을 보관했어요. '}
              {repairs.length === 2 &&
                repairs[1].outcome === 'HOLD' &&
                '두 차례 수정 후에도 검토가 필요해요. '}
              {recoverReview
                ? '검수 기록이 없어 기존 초안을 먼저 다시 검수해요. 통과하면 원문을 유지하고, 지적이 있을 때만 자료와 대조해 원인을 분석하고 수정해요.'
                : '검수 지적을 원본 자료와 대조해 원인을 찾고, 수정본을 별도로 검수해요.'}
              <br />
              {preview
                ? '예시로만 진행해요. 실제 RAON 호출과 업로드는 없어요.'
                : `수정 최대 2회 · RAON 최대 ${recoverReview ? 7 : 6}회 호출 · 통과 후 직접 업로드`}
            </p>
            <Button
              variant="primary"
              disabled={!enabled || !repairReady}
              onClick={repair}
            >
              <Sparkles size={16} aria-hidden="true" />
              {recoverReview
                ? '검수 재시도 및 자동 수정'
                : 'RAON 자동 수정 및 재검수'}
            </Button>
            {!repairReady && (
              <small>
                {recoverReview
                  ? '검수 재시도를 지원하는 출제 서버 연결을 기다리고 있어요.'
                  : '출제 서버가 자동 수정을 처리할 수 있는 상태인지 확인해 주세요.'}
              </small>
            )}
          </div>
        ) : (
          !preview && (
            <p>
              자동 수정 대상이 아니에요. 하단의 수정·재검수를 이용해 주세요.
            </p>
          )
        ))}
    </section>
  );
}

function DraftDialog({
  item,
  enabled,
  preview,
  trial,
  repairReady,
  close,
  revise,
}: {
  item: GenerationDetail;
  enabled: boolean;
  preview: boolean;
  trial: boolean;
  repairReady: boolean;
  close: () => void;
  revise: (action: GenerationAction) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [edit, setEdit] = useState(false);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const { draft: d } = item;
  const type = d?.assessment ?? item.assessment;
  const c = d?.candidate,
    a = d?.instructor;
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!c || !a || trial) return;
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
        <h2 className="title-section" aria-live="polite">
          {draftStage(item, preview)} · v{item.revision}
        </h2>
        <Button size="small" onClick={close}>
          닫기
        </Button>
      </div>
      {preview && (
        <p className={styles.scope}>
          {item.previewSource === 'raon'
            ? item.report?.review
              ? 'RAON 검수 응답을 받았어요.'
              : isPending(item.state)
                ? '도구 선택 → 문제 생성 → 자료 검산·중복 검사 → RAON 검수'
                : 'RAON 검수가 완료되지 않았어요.'
            : '예시 문제예요. 실제 RAON 생성·검수는 진행하지 않았어요.'}
        </p>
      )}
      <p>{item.prompt}</p>
      {item.error && <p role="alert">{describe(item.error)}</p>}
      <DraftReview
        item={item}
        preview={preview}
        enabled={enabled}
        repairReady={repairReady}
        repair={
          edit || trial
            ? undefined
            : () =>
                revise({
                  action: 'repair',
                  key: crypto.randomUUID(),
                  id: item.id,
                })
        }
      />
      {c && a && (
        <form onSubmit={save}>
          <p>
            {type && ASSESSMENTS[type].name + ' · '}
            {c.level} · {c.minutes}분 · 응시자에게 보이는 내용
          </p>
          {field('title', c.title, '제목', 60)}
          {field('background', c.background, '업무 상황', 1000)}
          <b>{type === 'knowledge' ? '답안 작성 안내' : '판단 기준'}</b>
          {c.rules.map((rule) => (
            <p key={rule}>{rule}</p>
          ))}
          {c.materials && !c.rows.length && (
            <p className={styles.materials}>{c.materials}</p>
          )}
          {!!item.attachments?.length && (
            <div className={styles.attachments}>
              {item.attachments.map(({ path: file, body }) => (
                <a
                  key={file}
                  href={'data:' + FILE_TYPES[file] + ';base64,' + body}
                  download={file}
                >
                  <Download size={15} aria-hidden="true" /> {file}
                </a>
              ))}
            </div>
          )}
          {c.materials && !!c.rows.length && (
            <details>
              <summary>원장과 변경 기록 펼쳐 보기</summary>
              <p className={styles.materials}>{c.materials}</p>
            </details>
          )}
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
            field(
              'q' + i,
              text,
              (type === 'knowledge' || type === 'application'
                ? '문항 '
                : '과제 ') +
                (i + 1),
              1600,
              true,
            ),
          )}
          {field('submission', c.submission, '제출 방법', 500, !!type)}
          <h3>관리자 전용 · 채점 자료</h3>
          {type ? (
            Object.entries(a.answer).map(([name, answer]) => (
              <p key={name}>
                <strong>{name}</strong>　{String(answer)}
              </p>
            ))
          ) : (
            <pre>{JSON.stringify(a.answer, null, 2)}</pre>
          )}
          {field('example', a.example, '풀이 근거')}
          {a.rubric.map(([name, points, text], i) =>
            field('r' + i, text, name + ' · ' + points + '점'),
          )}
          {a.interview.map((text, i) =>
            field(
              'i' + i,
              text,
              (type === 'knowledge' ? '문항 해설 ' : '이해도 질문 ') + (i + 1),
            ),
          )}
          {!!d.trace.length && (
            <details>
              <summary>실행한 MCP 도구 {d.trace.length}개</summary>
              <p>{d.trace.map((t) => t.name).join(' · ')}</p>
            </details>
          )}
          {!preview && !trial && ['PASSED', 'HOLD'].includes(item.state) && (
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
