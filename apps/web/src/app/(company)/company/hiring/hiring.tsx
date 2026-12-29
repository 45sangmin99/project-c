'use client';

import { ApplicantImport } from './applicant-import';
import demoDescriptions from './demo-descriptions.json';
import {
  hiringStages,
  pipelineSchema,
  type HiringData,
  type HiringAction,
} from '@project-c/contracts';
import {
  IconDots,
  IconUsers,
  IconMail,
  IconCalendarEvent,
  IconDownload,
  IconNotes,
  IconBan,
  IconUser,
  IconChecks,
  IconSquareMinus,
  IconMailForward,
  IconArrowBackUp,
  IconChartBar,
  IconFilter,
  IconCheck,
  IconPlus,
  IconLayoutKanban,
  IconList,
  IconX,
  IconSearch,
  IconChevronRight,
  IconArrowRight,
} from '@tabler/icons-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Fragment,
  useState,
  useMemo,
  useRef,
  useEffect,
  useTransition,
  useLayoutEffect,
  type FormEvent,
  type ReactNode,
} from 'react';
import { ScrollItems } from './scroll-items';
import s from './hiring.module.css';

import { developerResult } from './developer-results';
import { AssessmentFlow } from './assessment-flow';
import { CopyInvitation } from '@/components/company/copy-invitation';
import type { CompanyExam } from '@/components/company/exam';
import { createRecordHref } from '@/components/proctoring/recording-anchor';
import { canInvite, getInviteState } from './invite-state';
import { InviteStatus } from './invite-status';
import { Toast, type ToastMessage } from '@/components/ui/toast';
import {
  designJobId,
  ongoingEntries,
  encodeEntries,
  restoreEntries,
  type Flow,
  type Entry,
} from './assessment-session';
import { CandidateReview } from './candidate-review';
import type { Application } from './application';
import { sampleExam, sampleScreening } from './screening';
import {
  ActionForm,
  downloadSelection,
  type SelectionAction,
} from './applicant-actions';
type Person = HiringData['people'][number];
type View = 'home' | 'board' | 'list';
type Modal =
  | 'edit'
  | 'open'
  | 'add'
  | 'person'
  | 'connect'
  | 'import'
  | 'invite'
  | 'status'
  | 'close';
const titles = {
  edit: '공고 수정',
  open: '새 공고',
  add: '지원자 등록',
  connect: '평가 연결',
  import: '응시자 가져오기',
  invite: '응시 링크 만들기',
  status: '응시 현황',
  person: '지원자 상세',
  close: '공고 상태 변경',
};

function Dialog({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={s.modal}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className={s.row}>
        <h2>{title}</h2>
        <button type="button" aria-label="닫기" onClick={close}>
          <IconX size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function Hiring({
  org,
  organizations,
  userId,
  data,
  linkedExams,
  canProctor,
}: {
  org: string;
  organizations: readonly { id: string; name: string }[];
  userId?: string;
  data: HiringData;
  /** 공고에 연결한 평가. 응시 상태와 링크는 여기에만 있다. */
  linkedExams: readonly CompanyExam[];
  canProctor: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const { jobs: serverJobs, people: original, events, exams, invites } = data;
  const opening = serverJobs.find(
    (j) =>
      j.examId === sampleExam &&
      !original.some((p) => p.jobId === j.id && p.screeningScore != null) &&
      j.stages.includes('서류') &&
      j.stages.includes('AI 평가'),
  );
  const {
    generated,
    scores: demoScores,
    profiles,
  } = useMemo(
    () =>
      opening
        ? sampleScreening(opening.id, original)
        : {
            generated: [],
            profiles: new Map<string, Application>(),
            scores: new Map<string, number>(),
          },
    [opening, original],
  );
  const scores = useMemo(() => {
    const result = new Map(demoScores);
    for (const p of original)
      if (p.screeningScore != null) result.set(p.id, p.screeningScore);
    return result;
  }, [demoScores, original]);
  const jobs = opening
    ? [
        opening,
        {
          ...opening,
          id: designJobId,
          title: '[공개채용] 2027 신입 프로덕트 디자이너 채용',
          examId: null,
          planId: null,
          ...demoDescriptions['신입 프로덕트 디자이너'],
          closed: false,
          stages: [...hiringStages],
        },
        ...serverJobs.filter((j) => j !== opening),
      ]
    : serverJobs;
  const seed = useMemo(
    () =>
      ongoingEntries(
        generated.filter((p) => p.stage === 'AI 평가').map((p) => p.id),
      ),
    [generated],
  );
  const [sent, setSent] = useState(seed);
  const sessionKey = 'sphinx:demo:assessment:v2:' + org + ':' + opening?.id;
  useEffect(() => {
    if (!opening) return;
    try {
      const raw = sessionStorage.getItem(sessionKey);
      setSent(raw ? restoreEntries(raw, seed, new Set(scores.keys())) : seed);
    } catch {
      setSent(seed);
    }
  }, [sessionKey, seed, scores, opening]);
  function saveEntries(entries: Map<string, Entry>) {
    setSent(entries);
    try {
      sessionStorage.setItem(sessionKey, encodeEntries(entries));
    } catch {
      // 저장소 접근이 제한된 브라우저에서는 현재 화면의 상태를 유지한다.
    }
  }
  const [message, notify] = useState<ToastMessage | null>(null);
  const [moved, setMoved] = useState(new Set<string>());
  const [threshold, setThreshold] = useState('');

  const [action, setAction] = useState<SelectionAction>();
  const [reviewIds, reviewOnly] = useState<Set<string>>();
  const [rejected, reject] = useState(new Set<string>());
  const [undo, setUndo] = useState<Person[]>([]);
  const people: Person[] = [...generated, ...original].map((p) =>
    rejected.has(p.id)
      ? { ...p, stage: '불합격' }
      : moved.has(p.id) || sent.has(p.id)
        ? {
            ...p,
            stage: sent.get(p.id)?.interview ? '면접' : 'AI 평가',
          }
        : p,
  );

  const job = jobs.find((j) => j.id === params.get('job'));
  const view: View =
    params.get('view') === 'list'
      ? 'list'
      : params.get('view') === 'board' || job
        ? 'board'
        : 'home';
  const stage = view === 'list' ? (params.get('stage') ?? '') : '';
  function setStage(value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set('stage', value);
    else next.delete('stage');
    window.history.replaceState(null, '', '?' + next);
  }
  const [pipeline, setPipeline] = useState<string[]>([]);
  const stages =
    job?.stages ??
    Array.from(
      new Set([
        ...jobs.flatMap((j) => j.stages.slice(0, -2)),
        '합격',
        '불합격',
      ]),
    );
  const member = (id: string | null) =>
    data.members.find((m) => m.id === id)?.name ?? '미지정';
  const [q, setQ] = useState('');
  const [modal, setModal] = useState<Modal | null>(null);
  const [person, setPerson] = useState<Person>();
  const [examId, setExamId] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const [closed, setClosed] = useState(false);
  const linked = new Set(jobs.map((j) => j.examId));
  const available = exams.filter((e) => !linked.has(e.id));
  const taken = new Set(people.map((p) => p.inviteId));
  const remaining = invites.filter(
    (i) => i.examId === job?.examId && !taken.has(i.id),
  );
  const byInvite = new Map(invites.map((i) => [i.id, i]));
  const byJob = new Map(jobs.map((j) => [j.id, j]));
  const invite = person?.inviteId ? byInvite.get(person.inviteId) : undefined;
  const applicants = new Map(
    linkedExams.flatMap((e) => e.applicants.map((a) => [a.id, a])),
  );
  const applicant = applicants.get(person?.inviteId ?? '');
  const exam = linkedExams.find((e) => e.id === job?.examId);
  const personExam = linkedExams.find((e) => e.id === invite?.examId);
  const pool = people.filter((p) =>
    job ? p.jobId === job.id : view !== 'home' || !byJob.get(p.jobId)?.closed,
  );
  const [notes, setNotes] = useState(new Map<string, string>());
  const [candidate, setCandidate] = useState<Person>();
  const [flow, setFlow] = useState<Flow>();
  const designJob = job?.id === designJobId;
  const [mode, setMode] = useState<'direct' | 'csv' | 'api'>('direct');
  const manages = (j: typeof job) =>
    !!j &&
    !!userId &&
    (j.ownerId === userId ||
      (!j.ownerId &&
        data.members.length === 1 &&
        data.members[0].id === userId));
  const applicantsUrl =
    '/api/company/recruiting/' + org + '/jobs/' + job?.id + '/applicants';
  // 시연 공고의 지원자는 브라우저에서만 만든 가상의 인물이라 실제로 초대하지 않는다.
  const isDemo = job && (job === opening || designJob);
  const canSend = isDemo && manages(job) && !job.closed;
  const canCreateLinks =
    !isDemo && manages(job) && !job?.closed && exam?.state === 'open';
  const canMove =
    canSend ||
    (manages(job) &&
      !job?.closed &&
      job?.stages[0] === '서류' &&
      job.stages[1] === 'AI 평가');
  const tracked = pool.filter((p) => sent.has(p.id) && p.stage !== '불합격');
  const graded = tracked.filter((p) => sent.get(p.id)?.state === '채점 완료');
  const recipients = new Set(flow?.mode === 'send' ? flow.ids : []);
  function launch(ids: string[]) {
    if (!canSend || !ids.length) return;
    const entry = sent.get(ids[0]);
    setFlow(
      entry
        ? { mode: entry.state === '채점 완료' ? 'results' : 'status' }
        : { mode: 'send', ids },
    );
  }
  function send(start: string, end: string, examName: string, examId: string) {
    if (flow?.mode !== 'send') return;
    const next = new Map(sent);
    for (const id of recipients)
      next.set(id, { start, end, examName, examId, state: '미응시' });
    saveEntries(next);
    setFlow(undefined);
    anchor.current = null;
    check(new Set());
    filterBy('');
    notify({
      tone: 'success',
      text:
        recipients.size.toLocaleString('ko-KR') + '명에게 평가 링크 발송 완료',
    });
  }
  function remind(ids: string[]) {
    const next = new Map(sent);
    for (const id of ids) {
      const entry = next.get(id);
      if (entry?.state === '미응시') next.set(id, { ...entry, reminded: true });
    }
    saveEntries(next);
  }
  function confirmInterview(ids: string[]) {
    const chosen = new Set(ids);
    const next = new Map(sent);
    for (const p of graded) {
      const entry = next.get(p.id);
      if (entry) next.set(p.id, { ...entry, interview: chosen.has(p.id) });
    }
    saveEntries(next);
    check(new Set());
    filterBy('');
    notify({ tone: 'success', text: chosen.size + '명 면접 대상자 선정 완료' });
  }
  const valid = /^\d{1,3}$/.test(threshold) && Number(threshold) <= 100;
  const [checks, check] = useState(new Set<string>());
  const [filter, filterBy] = useState('');
  const anchor = useRef<string | null>(null);
  const [menu, openMenu] = useState<{
    stage: string;
    person?: Person;
    x: number;
    y: number;
  }>();
  function selectRange(
    group: Person[],
    person: Person,
    shift: boolean,
    value: boolean,
  ) {
    const from = shift ? group.findIndex((p) => p.id === anchor.current) : -1;
    if (from < 0) {
      mark([person.id], value);
      anchor.current = person.id;
      return;
    }
    const to = group.indexOf(person);
    const first = anchor.current;
    mark(
      group.slice(Math.min(from, to), Math.max(from, to) + 1).map((p) => p.id),
      value,
    );
    anchor.current = first;
  }

  const popup = useRef<HTMLDivElement>(null);
  function hide() {
    popup.current?.hidePopover();
  }
  function context(e: React.MouseEvent, stage: string, person?: Person) {
    e.preventDefault();
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    openMenu({
      stage,
      person,
      x: e.clientX || rect.left,
      y: e.clientY || rect.bottom,
    });
  }
  useLayoutEffect(() => {
    const panel = popup.current;
    if (!panel || !menu) return;
    panel.showPopover();
    const place = () => {
      panel.style.left =
        Math.max(
          6,
          Math.min(menu.x, window.innerWidth - panel.offsetWidth - 8),
        ) + 'px';
      panel.style.top =
        Math.max(
          6,
          Math.min(menu.y, window.innerHeight - panel.offsetHeight - 8),
        ) + 'px';
    };
    place();
    panel.querySelector('button')?.focus({ preventScroll: true });
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [menu]);
  function mark(ids: string[], value: boolean) {
    anchor.current = null;
    const next = new Set(checks);
    for (const id of ids) {
      if (value) next.add(id);
      else next.delete(id);
    }
    check(next);
  }
  const displayed = pool;
  function status(p: Person) {
    const round = sent.get(p.id);
    if (round) return p.stage === '면접' ? '면접 대상' : round.state;
    if (moved.has(p.id)) return '초대 전';
    if (p.stage === '서류' && scores.has(p.id))
      return '서류 점수 ' + scores.get(p.id) + '점';
    // 시험 API는 지원자가 아주 많으면 일부만 준다. 그때는 채용 API의 상태를 쓴다.
    const a =
      applicants.get(p.inviteId ?? '') ?? byInvite.get(p.inviteId ?? '');
    return a ? getInviteState(a) : '';
  }
  function task(p: Person) {
    if (byJob.get(p.jobId)?.closed) return '';
    if (p.stage === '서류') return '서류 검토';
    if (p.stage === 'AI 평가' && ['응시 완료', '채점 완료'].includes(status(p)))
      return '결과 검토';
    if (p.stage.includes('면접')) return '면접 진행';
    return '';
  }
  const boardStages = stages.filter((name) => name !== '불합격');
  const visible = displayed.filter(
    (p) =>
      (view !== 'board' || p.stage !== '불합격') &&
      (!canMove ||
        view !== 'board' ||
        p.stage !== '서류' ||
        !threshold ||
        (valid && (scores.get(p.id) ?? -1) >= Number(threshold))) &&
      (!canSend ||
        view !== 'board' ||
        p.stage !== 'AI 평가' ||
        !filter ||
        (status(p) || '미연결') === filter) &&
      (!stage || p.stage === stage || task(p) === stage) &&
      [p.name, p.email, p.position, byJob.get(p.jobId)?.title]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  function cardScore(p: Person) {
    if (p.stage === '서류') return scores.get(p.id);
    const entry = sent.get(p.id);
    if (
      entry?.state === '채점 완료' &&
      (p.stage === 'AI 평가' || p.stage === '면접')
    )
      return developerResult(entry.reportIndex).total;
  }
  function groupFor(t: string) {
    return visible
      .filter((p) => p.stage === t)
      .sort((a, b) =>
        ['서류', 'AI 평가', '면접'].includes(t)
          ? (cardScore(b) ?? -1) - (cardScore(a) ?? -1)
          : Number(moved.has(b.id)) - Number(moved.has(a.id)),
      );
  }
  const profile = candidate && profiles.get(candidate.id);
  const peers = candidate
    ? (view === 'board' ? groupFor(candidate.stage) : visible).filter(
        (p) =>
          p.stage === candidate.stage &&
          (reviewIds || profiles.has(p.id)) &&
          (!reviewIds || reviewIds.has(p.id)),
      )
    : [];
  const position = peers.findIndex((p) => p.id === candidate?.id);
  const round = candidate && sent.get(candidate.id);
  const reportIndex =
    round?.state === '채점 완료' ? round.reportIndex : undefined;
  const picked = visible.filter((p) => checks.has(p.id));
  const screened = picked.filter(
    (p) => p.stage === '서류' && scores.has(p.id) && !p.inviteId,
  );
  const invitable = canCreateLinks
    ? picked.filter((p) => canInvite(p, stages))
    : [];
  const waiting = picked.filter(
    (p) => p.stage === 'AI 평가' && moved.has(p.id) && !sent.has(p.id),
  );
  const column = menu ? groupFor(menu.stage) : [];
  const chosen = column.filter((p) => checks.has(p.id));
  const target =
    menu?.person && !checks.has(menu.person.id)
      ? [menu.person]
      : chosen.length
        ? chosen
        : column;
  const reviewable = canSend
    ? target
    : target.filter((p) => profiles.has(p.id));
  function saveAction(note: string) {
    if (!action) return;
    const isRejection = action.title === '불합격 처리';
    if (isRejection) {
      reject(new Set([...rejected, ...action.people.map((p) => p.id)]));
      setUndo(action.people);
      check(new Set());
      anchor.current = null;
    }
    if (!isRejection || note.trim() !== '[불합격 사유]')
      setNotes((prev) => {
        const next = new Map(prev);
        for (const p of action.people)
          next.set(p.id, [next.get(p.id), note].filter(Boolean).join('\n'));
        return next;
      });
    setAction(undefined);
  }
  const linkable = canCreateLinks
    ? target.filter((p) => canInvite(p, stages))
    : [];
  const eligible = target.filter((p) => !p.inviteId && scores.has(p.id));
  const pendingIds = target
    .filter((p) => moved.has(p.id) && !sent.has(p.id))
    .map((p) => p.id);
  const hasSent = target.some((p) => sent.has(p.id));
  async function move(group: Person[]) {
    if (!canMove || !group.length || busy || pending) return;
    if (!canSend) {
      setBusy(true);
      try {
        const response = await fetch(applicantsUrl, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'X-Sphinx-Request': 'hiring',
          },
          body: JSON.stringify({
            from: '서류',
            to: 'AI 평가',
            personIds: group.map((p) => p.id),
          }),
        });
        if (!response.ok) {
          notify({
            tone: 'info',
            text:
              response.status === 409
                ? '전형이 변경되었습니다. 새로고침 후 다시 선택하세요.'
                : response.status === 400
                  ? '한 번에 최대 5,000명까지 선택하세요.'
                  : '공고 담당자 권한과 로그인 상태를 확인하세요.',
          });
          return;
        }
        notify({
          tone: 'success',
          text: group.length.toLocaleString('ko-KR') + '명 AI 평가로 이동',
        });
        start(() => router.refresh());
      } catch {
        notify({ tone: 'info', text: '새로고침 후 이동 여부를 확인하세요.' });
        return;
      } finally {
        setBusy(false);
      }
    } else setMoved(new Set([...moved, ...group.map((p) => p.id)]));
    anchor.current = null;
    check(new Set());
    setThreshold('');
    filterBy('');
    setQ('');
    hide();
  }
  function go(mode: View, jobId = '', filter = '') {
    setFlow(undefined);
    setQ('');
    anchor.current = null;
    check(new Set());
    setThreshold('');
    filterBy('');
    const next = new URLSearchParams({ org, view: mode });
    if (jobId) next.set('job', jobId);
    if (filter) next.set('stage', filter);
    router.push('/company/hiring?' + next);
  }
  function show(m: Modal, p?: Person, id = '') {
    if (p && (profiles.has(p.id) || (canSend && notes.has(p.id)))) {
      reviewOnly(profiles.has(p.id) ? undefined : new Set([p.id]));
      setCandidate(p);
      return;
    }
    if (p && (moved.has(p.id) || sent.has(p.id))) {
      if (job?.id !== p.jobId) go('board', p.jobId);
      else launch([p.id]);
      return;
    }
    setError('');
    if (m === 'open' || m === 'edit')
      setPipeline(
        (m === 'edit' && job ? job.stages : hiringStages).slice(0, -2),
      );
    setMode('direct');
    setModal(m);
    setPerson(p);
    setExamId(id);
  }
  const [invitees, setInvitees] = useState<Person[]>([]);
  function askInvite(group: Person[]) {
    setInvitees(group);
    show('invite');
  }
  async function save(action: HiringAction) {
    if (busy || pending) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/company/recruiting/' + org, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(action),
      });
      if (!response.ok) {
        setError(
          response.status === 409 && action.type === 'invite'
            ? '이미 링크를 만든 지원자가 있거나, 응시 기간이 끝났거나, 초대가 1,000명을 넘습니다. 새로고침 후 다시 선택해 주세요.'
            : response.status === 409
              ? '중복된 항목이 있거나 다른 담당자가 수정했습니다. 새로고침 후 확인해 주세요.'
              : response.status === 400
                ? '입력 내용을 확인해 주세요.'
                : '저장할 수 없습니다. 로그인과 기업 권한을 확인해 주세요.',
        );
        return;
      }
      const { id } = await response.json();
      if (action.type === 'invite') {
        // 만든 링크를 바로 복사할 수 있게 현황을 연다.
        setModal('status');
        check(new Set());
        anchor.current = null;
      } else setModal(null);
      start(() => {
        if (action.type === 'open') go('board', id);
        if (action.type === 'add' || action.type === 'import') {
          setStage('');
          setQ('');
        }
        router.refresh();
      });
    } catch {
      setError('연결이 끊겼습니다. 새로고침 후 저장 여부를 확인해 주세요.');
    } finally {
      setBusy(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (modal === 'add' && mode !== 'direct') return;
    const f = new FormData(e.currentTarget);
    const value = (k: string) => String(f.get(k) ?? '').trim();
    const settings = {
      idealCandidate: value('idealCandidate'),
      ownerId: value('ownerId') || null,
      reviewerId: value('reviewerId') || null,
      stages: [...pipeline.map((t) => t.trim()), '합격', '불합격'],
    };
    if (modal === 'open' || modal === 'edit') {
      if (!pipelineSchema.safeParse(settings.stages).success)
        return setError('전형 이름은 빈칸이나 중복 없이 입력해 주세요.');
      if (modal === 'edit' && job) {
        const used = pool.find((p) => !settings.stages.includes(p.stage));
        if (used)
          return setError(
            used.stage +
              ' 단계에 지원자가 있습니다. 지원자를 먼저 이동해 주세요.',
          );
        if ((job.planId || job.examId) && !settings.stages.includes('AI 평가'))
          return setError('연결된 평가가 있어 AI 평가 단계를 유지해야 합니다.');
      }
    }
    if (modal === 'open')
      return save({
        ...settings,
        type: 'open',
        title: value('title'),
        description: value('description'),
        examId: examId || null,
      });
    if (modal === 'edit' && job)
      return save({
        type: 'edit',
        ...settings,
        revision: job.revision,
        jobId: job.id,
        title: value('title'),
        description: value('description'),
        previousTitle: job.title,
        previousDescription: job.description,
      });
    if (
      modal === 'person' &&
      person &&
      value('stage') === person.stage &&
      !value('note') &&
      !value('invite')
    ) {
      setModal(null);
      return;
    }
    if (modal === 'person' && person)
      return save({
        type: 'update',
        personId: person.id,
        revision: person.revision,
        stage: value('stage') as Person['stage'],
        note: value('note'),
        inviteId: value('invite') || person.inviteId,
      });
    if (!job) return;
    const jobId = job.id;
    if (modal === 'add')
      return save({
        type: 'add',
        jobId,
        name: value('name'),
        email: value('email'),
      });
    if (modal === 'connect') return save({ type: 'connect', jobId, examId });
    if (modal === 'import') return save({ type: 'import', jobId });
    if (modal === 'invite')
      return save({
        type: 'invite',
        jobId,
        personIds: invitees.map((p) => p.id),
      });
    if (modal === 'close')
      return save({ type: 'close', jobId, closed: !job.closed });
  }
  const personJob = byJob.get(person?.jobId ?? '');
  const options = invites.filter(
    (i) => i.examId === personJob?.examId && !taken.has(i.id),
  );
  const selectedJobs = jobs.filter((j) => j.closed === closed);
  return (
    <main className={'container ' + s.page} aria-busy={pending}>
      <Toast message={message} onHide={() => notify(null)} />
      <div className={s.row}>
        <div>
          {job ? (
            <button className={s.back} onClick={() => go('home')}>
              채용 관리 /
            </button>
          ) : organizations.length > 1 ? (
            <select
              aria-label="기업"
              value={org}
              onChange={(e) =>
                router.push('/company/hiring?org=' + e.target.value)
              }
            >
              {organizations.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          ) : null}
          <h1>
            {job?.title ?? (view === 'home' ? '채용 관리' : '전체 지원자')}
            {job?.closed && ' · 마감'}
          </h1>
        </div>
        <div className={s.tools}>
          {job ? (
            <>
              {!isDemo && exam && exam.applicants.length > 0 && (
                <button className={s.btn} onClick={() => show('status')}>
                  응시 현황
                </button>
              )}
              {canProctor &&
                exam?.isProctored &&
                exam.applicants.length > 0 && (
                  <Link
                    className={s.btn}
                    href={'/company/exams/' + exam.id + '/monitor'}
                  >
                    감독 현황판
                  </Link>
                )}
              {canSend && tracked.length > 0 && (
                <>
                  <button
                    className={s.btn}
                    onClick={() => setFlow({ mode: 'status' })}
                  >
                    응시 현황
                  </button>
                  {!!graded.length && (
                    <button
                      className={s.primary}
                      onClick={() => setFlow({ mode: 'results' })}
                    >
                      평가 결과 비교 ({graded.length}명)
                    </button>
                  )}
                </>
              )}
              {!designJob && manages(job) && (
                <>
                  {!job.closed && (
                    <button className={s.btn} onClick={() => show('edit')}>
                      공고 수정
                    </button>
                  )}
                  <button className={s.btn} onClick={() => show('close')}>
                    {job.closed ? '재개' : '공고 마감'}
                  </button>
                  {!job.closed && (
                    <button className={s.primary} onClick={() => show('add')}>
                      <IconPlus size={17} />
                      지원자 등록
                    </button>
                  )}
                </>
              )}
              {canSend && flow && (
                <AssessmentFlow
                  opening={job}
                  storageKey={sessionKey + ':plans:' + job.id}
                  key={job.id}
                  exam={
                    designJob
                      ? '프로덕트 디자인 실무 평가 · 모바일 주문서 개선'
                      : (exams.find((e) => e.id === job.examId)?.name ??
                        'AI 활용평가')
                  }
                  people={
                    flow.mode === 'send'
                      ? pool.filter((p) => recipients.has(p.id))
                      : tracked
                  }
                  flow={flow}
                  entries={sent}
                  send={send}
                  remind={remind}
                  confirmInterview={confirmInterview}
                  close={() => setFlow(undefined)}
                />
              )}
            </>
          ) : (
            <>
              <button
                className={s.btn}
                onClick={() => go(view === 'home' ? 'list' : 'home')}
              >
                {view === 'home' ? '전체 지원자' : '공고 목록'}
              </button>
              <button className={s.primary} onClick={() => show('open')}>
                <IconPlus size={17} />새 공고
              </button>
            </>
          )}
        </div>
      </div>
      {view === 'home' ? (
        <>
          <div className={s.tabs}>
            {[false, true].map((c) => (
              <button
                key={String(c)}
                aria-pressed={closed === c}
                onClick={() => setClosed(c)}
              >
                {c ? '마감' : '진행 중'}{' '}
                {jobs.filter((j) => j.closed === c).length}
              </button>
            ))}
          </div>
          {selectedJobs.length ? (
            <div className={s.scroll}>
              <table>
                <thead>
                  <tr>
                    <th>공고명</th>
                    <th>지원자</th>
                    <th>진행 전형</th>
                    <th>담당자</th>
                    <th>평가자</th>
                    <th>최종 합격</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedJobs.map((j) => {
                    const group = people.filter((p) => p.jobId === j.id);
                    return (
                      <tr key={j.id}>
                        <td>
                          <button
                            className={s.title}
                            onClick={() => go('board', j.id)}
                          >
                            {j.title}
                            <IconChevronRight size={16} />
                          </button>
                        </td>
                        <td>{group.length.toLocaleString('ko-KR')}</td>
                        <td>
                          <div className={s.steps}>
                            {j.stages.slice(0, -2).map((t, index) => (
                              <Fragment key={t}>
                                {index > 0 && (
                                  <IconArrowRight
                                    size={16}
                                    stroke={1.75}
                                    aria-hidden="true"
                                  />
                                )}
                                <button onClick={() => go('list', j.id, t)}>
                                  {t}{' '}
                                  <b>
                                    {group
                                      .filter((p) => p.stage === t)
                                      .length.toLocaleString('ko-KR')}
                                    명
                                  </b>
                                </button>
                              </Fragment>
                            ))}
                          </div>
                        </td>
                        <td>{member(j.ownerId)}</td>
                        <td>{member(j.reviewerId)}</td>
                        <td>
                          <button onClick={() => go('list', j.id, '합격')}>
                            {group.filter((p) => p.stage === '합격').length}명
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className={s.empty}>
              {closed
                ? '마감한 공고가 없습니다.'
                : '진행 중인 공고가 없습니다.'}
            </div>
          )}
        </>
      ) : (
        <>
          {job && (
            <section className={s.details}>
              <div className={s.roles}>
                <span>
                  채용 담당자 <b>{member(job.ownerId)}</b>
                </span>
                <span>
                  평가자 <b>{member(job.reviewerId)}</b>
                </span>
              </div>

              {!designJob &&
                manages(job) &&
                !job.closed &&
                stages.includes('AI 평가') &&
                (!job.examId || remaining.length > 0) && (
                  <div className={s.tools}>
                    {job.examId ? (
                      <button className={s.btn} onClick={() => show('import')}>
                        응시자 {remaining.length}명 가져오기
                      </button>
                    ) : (
                      <>
                        {!job.planId && available.length > 0 && (
                          <button
                            className={s.btn}
                            onClick={() => show('connect')}
                          >
                            기존 평가 연결
                          </button>
                        )}
                        <Link
                          className={s.btn}
                          href={
                            '/company/hiring?org=' +
                            org +
                            '&job=' +
                            job.id +
                            '&view=assessment'
                          }
                        >
                          {job.planId
                            ? '평가 초안 이어서 작성'
                            : 'AI 평가 만들기'}
                        </Link>
                      </>
                    )}
                  </div>
                )}
            </section>
          )}
          <div className={s.workspace}>
            <div
              className={s.candidates}
              style={{
                flexBasis:
                  view === 'board'
                    ? Math.max(640, boardStages.length * 196)
                    : 740,
              }}
            >
              <div className={s.filters}>
                <label className={s.search}>
                  <IconSearch size={17} />
                  <input
                    aria-label="지원자 검색"
                    placeholder="이름, 이메일, 직무, 공고 검색"
                    value={q}
                    onChange={(e) => {
                      setQ(e.target.value);
                      anchor.current = null;
                      check(new Set());
                    }}
                  />
                </label>
                {canMove && view === 'board' && (
                  <>
                    <label className={s.scoreFilter}>
                      <input
                        aria-label="서류 통과 기준 점수"
                        type="number"
                        min={0}
                        max={100}
                        placeholder="서류"
                        value={threshold}
                        onChange={(e) => {
                          setThreshold(e.target.value);
                          anchor.current = null;
                          check(new Set());
                        }}
                      />
                      점 이상
                    </label>
                    {filter && (
                      <button
                        className={s.btn}
                        onClick={() => {
                          filterBy('');
                          anchor.current = null;
                          check(new Set());
                        }}
                      >
                        {filter} ×
                      </button>
                    )}
                  </>
                )}
                {view === 'list' && (
                  <select
                    aria-label="전형 필터"
                    value={stage}
                    onChange={(e) => setStage(e.target.value)}
                  >
                    <option value="">전형 전체</option>
                    {[...stages, '서류 검토', '결과 검토', '면접 진행'].map(
                      (t) => (
                        <option key={t}>{t}</option>
                      ),
                    )}
                  </select>
                )}
                <span>{visible.length.toLocaleString('ko-KR')}명</span>
                <div className={s.toggle}>
                  <button
                    aria-label="보드 보기"
                    aria-pressed={view === 'board'}
                    onClick={() => {
                      router.replace(
                        '?org=' +
                          org +
                          '&view=board' +
                          (job ? '&job=' + job.id : ''),
                      );
                    }}
                  >
                    <IconLayoutKanban size={19} />
                  </button>
                  <button
                    aria-label="목록 보기"
                    aria-pressed={view === 'list'}
                    onClick={() =>
                      router.replace(
                        '?org=' +
                          org +
                          '&view=list' +
                          (job ? '&job=' + job.id : ''),
                      )
                    }
                  >
                    <IconList size={19} />
                  </button>
                </div>
              </div>
              {view === 'board' && canSend && undo.length > 0 && (
                <div className={s.selection}>
                  <b>{undo.length}명 불합격 처리</b>
                  <button
                    className={s.btn}
                    onClick={() => {
                      const next = new Set(rejected);
                      for (const p of undo) next.delete(p.id);
                      reject(next);
                      setUndo([]);
                    }}
                  >
                    실행 취소
                  </button>
                  <button aria-label="알림 닫기" onClick={() => setUndo([])}>
                    <IconX size={16} />
                  </button>
                </div>
              )}
              {view === 'board' &&
                (canMove || canCreateLinks) &&
                picked.length > 0 && (
                  <div className={s.selection}>
                    <b>{picked.length.toLocaleString('ko-KR')}명 선택</b>
                    {screened.length > 0 && (
                      <button
                        className={s.primary}
                        onClick={() => move(screened)}
                      >
                        AI 평가로 이동 (
                        {screened.length.toLocaleString('ko-KR')}
                        명)
                      </button>
                    )}
                    {invitable.length > 0 && (
                      <button
                        className={s.primary}
                        onClick={() => askInvite(invitable)}
                      >
                        응시 링크 만들기 (
                        {invitable.length.toLocaleString('ko-KR')}명)
                      </button>
                    )}
                    {waiting.length > 0 && (
                      <button
                        className={s.primary}
                        onClick={() => launch(waiting.map((p) => p.id))}
                      >
                        평가 링크 발송 ({waiting.length.toLocaleString('ko-KR')}
                        명)
                      </button>
                    )}
                    <button
                      className={s.btn}
                      onClick={() => {
                        check(new Set());
                        anchor.current = null;
                      }}
                    >
                      선택 해제
                    </button>
                  </div>
                )}
              {view === 'board' ? (
                <div
                  className={s.board}
                  style={{
                    gridTemplateColumns:
                      'repeat(' +
                      boardStages.length +
                      ',minmax(var(--stage-width),1fr))',
                  }}
                >
                  {boardStages.map((t) => {
                    const group = groupFor(t);
                    return (
                      <section key={t}>
                        <h2 onContextMenu={(e) => context(e, t)}>
                          <input
                            type="checkbox"
                            aria-label={t + ' 전체 선택'}
                            disabled={!group.length}
                            checked={
                              !!group.length &&
                              group.every((p) => checks.has(p.id))
                            }
                            ref={(el) => {
                              if (el)
                                el.indeterminate =
                                  !el.checked &&
                                  group.some((p) => checks.has(p.id));
                            }}
                            onChange={(e) =>
                              mark(
                                group.map((p) => p.id),
                                e.target.checked,
                              )
                            }
                          />
                          {t}
                          <span>{group.length.toLocaleString('ko-KR')}</span>
                          <button
                            className={s.dots}
                            aria-label={t + ' 메뉴'}
                            onClick={(e) => context(e, t)}
                          >
                            <IconDots size={17} />
                          </button>
                        </h2>
                        <ScrollItems
                          items={group}
                          key={JSON.stringify([job?.id, q, threshold, filter])}
                        >
                          {(p, endRef) => (
                            <div
                              key={p.id}
                              ref={endRef}
                              className={s.card}
                              data-picked={checks.has(p.id)}
                              onContextMenu={(e) => context(e, t, p)}
                            >
                              <input
                                type="checkbox"
                                aria-label={p.name + ' 선택'}
                                checked={checks.has(p.id)}
                                onChange={(e) =>
                                  selectRange(
                                    group,
                                    p,
                                    (e.nativeEvent as MouseEvent).shiftKey,
                                    e.target.checked,
                                  )
                                }
                              />
                              <button
                                className={
                                  job && cardScore(p) !== undefined
                                    ? s.scoreCard
                                    : undefined
                                }
                                onClick={(e) => {
                                  if (e.shiftKey || e.metaKey || e.ctrlKey) {
                                    selectRange(
                                      group,
                                      p,
                                      e.shiftKey,
                                      e.shiftKey || !checks.has(p.id),
                                    );
                                    return;
                                  }
                                  anchor.current = p.id;
                                  show('person', p);
                                }}
                              >
                                <b>{p.name}</b>
                                {job && cardScore(p) !== undefined ? (
                                  <span>{cardScore(p)}점</span>
                                ) : (
                                  <>
                                    {job && p.email && <small>{p.email}</small>}
                                    {!job && (
                                      <small>{byJob.get(p.jobId)?.title}</small>
                                    )}
                                  </>
                                )}
                              </button>
                            </div>
                          )}
                        </ScrollItems>
                      </section>
                    );
                  })}
                </div>
              ) : visible.length ? (
                <div className={s.scroll}>
                  <table>
                    <thead>
                      <tr>
                        <th>지원자</th>
                        <th>채용 공고</th>
                        <th>전형</th>
                        <th>평가 상태</th>
                        <th>할 일</th>
                      </tr>
                    </thead>
                    <tbody>
                      <ScrollItems
                        items={visible}
                        key={JSON.stringify([job?.id, q, stage])}
                      >
                        {(p, endRef) => (
                          <tr key={p.id} ref={endRef}>
                            <td>
                              <button
                                className={s.title}
                                onClick={() => show('person', p)}
                              >
                                {p.name}
                                <IconChevronRight size={15} />
                              </button>
                            </td>
                            <td>{byJob.get(p.jobId)?.title}</td>
                            <td>{p.stage}</td>
                            <td>
                              {cardScore(p) !== undefined
                                ? cardScore(p) + '점'
                                : status(p) || '-'}
                            </td>
                            <td>{task(p) || '-'}</td>
                          </tr>
                        )}
                      </ScrollItems>
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className={s.empty}>조건에 맞는 지원자가 없습니다.</div>
              )}
            </div>
            {job && (
              <aside className={s.brief} aria-label="공고 정보">
                <h2>직무 설명</h2>
                {(job.description || '-').split('\n\n').map((block, i) => {
                  const [heading, ...body] = block.split('\n');
                  return (
                    <div key={i} className={s.jdBlock}>
                      {body.length ? (
                        <>
                          <h3>{heading}</h3>
                          <p>{body.join('\n')}</p>
                        </>
                      ) : (
                        <p>{heading}</p>
                      )}
                    </div>
                  );
                })}
                <h2>인재상</h2>
                <p>{job.idealCandidate || '-'}</p>
              </aside>
            )}
          </div>
        </>
      )}
      <div
        ref={popup}
        popover="auto"
        className={s.context}
        aria-label="지원자 작업"
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('button')) hide();
        }}
        onKeyDown={(e) => {
          if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
          e.preventDefault();
          const items = Array.from(e.currentTarget.querySelectorAll('button'));
          const index = items.indexOf(
            document.activeElement as HTMLButtonElement,
          );
          items[
            e.key === 'Home'
              ? 0
              : e.key === 'End'
                ? items.length - 1
                : (index + (e.key === 'ArrowDown' ? 1 : -1) + items.length) %
                  items.length
          ]?.focus();
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        {menu && (
          <>
            <header>
              <strong>
                {target.length === 1
                  ? target[0].name
                  : target.length.toLocaleString('ko-KR') +
                    '명 ' +
                    (chosen.length ? '선택' : '전체')}
              </strong>
              <span>{menu.stage}</span>
            </header>
            {reviewable.length > 1 && (
              <button
                onClick={() => {
                  reviewOnly(new Set(reviewable.map((p) => p.id)));
                  setCandidate(reviewable[0]);
                }}
              >
                <IconUsers />
                지원자 모아보기
                <em>{reviewable.length.toLocaleString('ko-KR')}명</em>
              </button>
            )}
            {menu.person && target.length === 1 && (
              <button onClick={() => show('person', menu.person)}>
                <IconUser />
                지원자 보기
              </button>
            )}
            {linkable.length > 0 && (
              <button className={s.action} onClick={() => askInvite(linkable)}>
                <IconMailForward />
                응시 링크 만들기
                <em>{linkable.length.toLocaleString('ko-KR')}명</em>
              </button>
            )}
            {canMove && menu.stage === '서류' && !!eligible.length && (
              <button className={s.action} onClick={() => move(eligible)}>
                <IconArrowRight />
                AI 평가로 이동
                <em>{eligible.length.toLocaleString('ko-KR')}명</em>
              </button>
            )}
            {canSend && menu.stage === 'AI 평가' && pendingIds.length > 0 && (
              <>
                <button className={s.action} onClick={() => launch(pendingIds)}>
                  <IconMailForward />
                  평가 링크 발송
                  <em>{pendingIds.length.toLocaleString('ko-KR')}명</em>
                </button>
                <button
                  onClick={() => {
                    const rest = new Set(moved);
                    for (const id of pendingIds) rest.delete(id);
                    setMoved(rest);
                    anchor.current = null;
                    check(new Set());
                    filterBy('');
                  }}
                >
                  <IconArrowBackUp />
                  서류로 되돌리기
                  <em>{pendingIds.length.toLocaleString('ko-KR')}명</em>
                </button>
              </>
            )}
            {canSend && hasSent && (
              <button onClick={() => setFlow({ mode: 'status' })}>
                <IconChartBar />
                응시 현황
              </button>
            )}
            {canSend && reviewable.length > 0 && (
              <div className={s.menuGroup}>
                <button
                  onClick={() =>
                    setAction({ title: '평가 메모 추가', people: reviewable })
                  }
                >
                  <IconNotes />
                  평가 메모 추가
                </button>
                <button
                  onClick={() =>
                    setAction({ title: '연락하기', people: reviewable })
                  }
                >
                  <IconMail />
                  연락하기<em>초안</em>
                </button>
                <button
                  onClick={() =>
                    setAction({ title: '일정 만들기', people: reviewable })
                  }
                >
                  <IconCalendarEvent />
                  일정 만들기<em>메모</em>
                </button>
              </div>
            )}
            {target.length > 0 && (
              <div className={s.menuGroup}>
                <button onClick={() => downloadSelection(target, scores)}>
                  <IconDownload />
                  명단 다운로드<em>CSV</em>
                </button>
              </div>
            )}
            {column.length > 0 && (
              <div className={s.menuGroup}>
                {chosen.length < column.length && (
                  <button
                    onClick={() =>
                      mark(
                        column.map((p) => p.id),
                        true,
                      )
                    }
                  >
                    <IconChecks />
                    전체 선택<em>{column.length.toLocaleString('ko-KR')}명</em>
                  </button>
                )}
                {chosen.length > 0 && (
                  <button
                    onClick={() =>
                      mark(
                        column.map((p) => p.id),
                        false,
                      )
                    }
                  >
                    <IconSquareMinus />
                    선택 해제<em>{chosen.length.toLocaleString('ko-KR')}명</em>
                  </button>
                )}
              </div>
            )}
            {canSend && menu.stage === 'AI 평가' && !menu.person && (
              <div className={s.menuGroup}>
                <small>
                  <IconFilter />
                  상태 필터
                </small>
                {[
                  '',
                  ...new Set(
                    pool
                      .filter((p) => p.stage === 'AI 평가')
                      .map((p) => status(p) || '미연결'),
                  ),
                ].map((v) => (
                  <button
                    key={v}
                    aria-pressed={filter === v}
                    onClick={() => {
                      filterBy(v);
                      anchor.current = null;
                      check(new Set());
                    }}
                  >
                    {v || '전체'}
                    {filter === v && <IconCheck />}
                  </button>
                ))}
              </div>
            )}
            {canSend &&
              reviewable.length > 0 &&
              !!(chosen.length || menu.person) && (
                <div className={s.menuGroup}>
                  <button
                    className={s.decline}
                    onClick={() =>
                      setAction({ title: '불합격 처리', people: reviewable })
                    }
                  >
                    <IconBan />
                    불합격 처리
                    <em>{reviewable.length.toLocaleString('ko-KR')}명</em>
                  </button>
                </div>
              )}
          </>
        )}
      </div>
      {action && (
        <Dialog title={action.title} close={() => setAction(undefined)}>
          <ActionForm action={action} save={saveAction} />
        </Dialog>
      )}
      {candidate && !profile && position >= 0 && (
        <Dialog title={candidate.name} close={() => setCandidate(undefined)}>
          <div className={s.basicReview}>
            <small>
              {candidate.stage} · {position + 1} / {peers.length}
            </small>
            {candidate.email && <p>{candidate.email}</p>}
            {scores.has(candidate.id) && (
              <b>서류 {scores.get(candidate.id)}점</b>
            )}
            <p>상세 지원서 없음</p>
            {notes.get(candidate.id) && (
              <p style={{ whiteSpace: 'pre-wrap' }}>
                {notes.get(candidate.id)}
              </p>
            )}
            <div className={s.row}>
              <button
                className={s.btn}
                disabled={!position}
                onClick={() => setCandidate(peers[position - 1])}
              >
                이전 지원자
              </button>
              <button
                className={s.btn}
                disabled={position === peers.length - 1}
                onClick={() => setCandidate(peers[position + 1])}
              >
                다음 지원자
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {candidate && profile && position >= 0 && (
        <CandidateReview
          key={candidate.id}
          name={candidate.name}
          id={candidate.id}
          stage={candidate.stage}
          title={byJob.get(candidate.jobId)?.title ?? ''}
          profile={profile}
          index={position}
          count={peers.length}
          navigate={(delta) => setCandidate(peers[position + delta])}
          close={() => setCandidate(undefined)}
          note={notes.get(candidate.id) ?? ''}
          saveNote={(text) =>
            setNotes((old) => new Map(old).set(candidate.id, text))
          }
          reportIndex={reportIndex}
          actionLabel={
            candidate.stage === '서류'
              ? 'AI 평가로 이동'
              : round?.state === '채점 완료'
                ? '평가 결과 비교'
                : round?.start
                  ? '응시 현황'
                  : '평가 링크 발송'
          }
          action={
            canSend && candidate.stage !== '불합격'
              ? () => {
                  setCandidate(undefined);
                  if (candidate.stage === '서류') move([candidate]);
                  else launch([candidate.id]);
                }
              : undefined
          }
        />
      )}
      {modal === 'status' && exam && (
        <Dialog title={titles.status} close={() => setModal(null)}>
          <InviteStatus exam={exam} canProctor={canProctor} />
        </Dialog>
      )}
      {modal && modal !== 'status' && (
        <Dialog
          title={titles[modal]}
          close={() => {
            if (!busy) setModal(null);
          }}
        >
          <form onSubmit={submit}>
            {(modal === 'open' || modal === 'edit') && (
              <>
                <label>
                  공고명
                  <input
                    name="title"
                    required
                    maxLength={120}
                    defaultValue={
                      modal === 'edit'
                        ? job?.title
                        : available.find((e) => e.id === examId)?.name
                    }
                  />
                </label>
                <label>
                  직무 설명
                  <textarea
                    defaultValue={modal === 'edit' ? job?.description : ''}
                    name="description"
                    rows={4}
                    maxLength={5000}
                  />
                </label>
                <label>
                  인재상
                  <textarea
                    name="idealCandidate"
                    rows={3}
                    maxLength={2000}
                    defaultValue={modal === 'edit' ? job?.idealCandidate : ''}
                  />
                </label>
                <div className={s.assign}>
                  {(['ownerId', 'reviewerId'] as const).map((key) => (
                    <label key={key}>
                      {key === 'ownerId' ? '채용 담당자' : '평가자'}
                      <select
                        name={key}
                        defaultValue={
                          (modal === 'edit'
                            ? job?.[key]
                            : data.members.length === 1
                              ? data.members[0].id
                              : null) ?? ''
                        }
                      >
                        <option value="">
                          {key === 'ownerId' ? '본인' : '미지정'}
                        </option>
                        {data.members.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
                <fieldset className={s.pipeline}>
                  <legend>전형 순서</legend>
                  {pipeline.map((t, i) => (
                    <div className={s.step} key={i}>
                      <span>{i + 1}</span>
                      <input
                        aria-label={'전형 ' + (i + 1)}
                        value={t}
                        required
                        maxLength={32}
                        onChange={(e) =>
                          setPipeline(
                            pipeline.map((v, k) =>
                              k === i ? e.target.value : v,
                            ),
                          )
                        }
                      />
                      <button
                        type="button"
                        aria-label={t + ' 위로'}
                        disabled={!i}
                        onClick={() => {
                          const next = pipeline.slice();
                          next.splice(i - 1, 0, ...next.splice(i, 1));
                          setPipeline(next);
                        }}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        aria-label={t + ' 삭제'}
                        disabled={pipeline.length === 1}
                        onClick={() =>
                          setPipeline(pipeline.filter((_, k) => k !== i))
                        }
                      >
                        삭제
                      </button>
                    </div>
                  ))}
                  <div className={s.row}>
                    <button
                      type="button"
                      className={s.btn}
                      disabled={pipeline.length >= 10}
                      onClick={() => setPipeline([...pipeline, ''])}
                    >
                      + 전형 추가
                    </button>
                    {!pipeline.includes('AI 평가') && pipeline.length < 10 && (
                      <button
                        type="button"
                        className={s.btn}
                        onClick={() => setPipeline([...pipeline, 'AI 평가'])}
                      >
                        + AI 평가
                      </button>
                    )}
                    <small>최종 결과 · 합격 / 불합격</small>
                  </div>
                </fieldset>
              </>
            )}
            {modal === 'connect' && (
              <label>
                연결할 평가
                <select
                  required={modal === 'connect'}
                  value={examId}
                  onChange={(e) => setExamId(e.target.value)}
                >
                  <option value="">평가 선택</option>
                  {available.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
                {examId && (
                  <small>
                    평가 한 건은 공고 한 곳에 연결됩니다. 연결 후 변경할 수
                    없습니다.
                  </small>
                )}
              </label>
            )}
            {modal === 'add' && job && (
              <>
                <div className={s.tools}>
                  {(['direct', 'csv', 'api'] as const).map((m, i) => (
                    <button
                      key={m}
                      disabled={busy}
                      type="button"
                      className={mode === m ? s.primary : s.btn}
                      aria-pressed={mode === m}
                      onClick={() => {
                        setMode(m);
                        setError('');
                      }}
                    >
                      {['직접 등록', 'CSV 일괄 등록', 'API 연동'][i]}
                    </button>
                  ))}
                </div>
                {mode === 'csv' &&
                  (job.stages[0] === '서류' ? (
                    <ApplicantImport
                      url={applicantsUrl}
                      busy={busy}
                      setBusy={setBusy}
                      done={(count) => {
                        setModal(null);
                        setThreshold('');
                        setQ('');
                        check(new Set());
                        notify({
                          tone: 'success',
                          text: count.toLocaleString('ko-KR') + '명 등록 완료',
                        });
                        start(() => router.refresh());
                      }}
                    />
                  ) : (
                    <p>첫 전형이 서류인 공고만 지원합니다.</p>
                  ))}
                {mode === 'api' && (
                  <>
                    <b>공고별 지원자 API</b>
                    <code style={{ overflowWrap: 'anywhere' }}>
                      {applicantsUrl}
                    </code>
                    <p>로그인 세션 필요 · 등록 및 이동은 공고 담당자 전용</p>
                    <a className={s.btn} href="/docs/applicants.md" download>
                      API 문서 다운로드
                    </a>
                  </>
                )}
              </>
            )}
            {modal === 'add' && mode === 'direct' && (
              <>
                <label>
                  지원자 이름
                  <input name="name" required maxLength={80} />
                </label>
                <label>
                  이메일 (선택)
                  <input type="email" name="email" maxLength={254} />
                </label>
              </>
            )}
            {modal === 'close' && (
              <p>
                {job?.closed
                  ? '공고를 다시 열까요?'
                  : '마감하면 지원자 추가와 전형 변경이 중지됩니다. 연결된 평가는 그대로 진행됩니다.'}
              </p>
            )}
            {modal === 'import' && (
              <>
                <p>
                  연결되지 않은 응시자 {remaining.length}명을 AI 평가 단계에
                  추가합니다. 같은 이름의 기존 지원자는 상세 화면에서 먼저
                  연결해 주세요.
                </p>
                <small>
                  {remaining
                    .slice(0, 10)
                    .map((i) => i.name)
                    .join(', ')}
                  {remaining.length > 10 && ' …'}
                </small>
              </>
            )}
            {modal === 'invite' && (
              <>
                <p>
                  {invitees
                    .slice(0, 5)
                    .map((p) => p.name)
                    .join(', ')}
                  {invitees.length > 5 && ' 외 ' + (invitees.length - 5) + '명'}
                  에게 줄 응시 링크를 만들고 AI 평가 단계로 옮깁니다. 만든
                  뒤에는 취소할 수 없습니다.
                </p>
                <small>
                  {exam?.name} · {exam?.endsOn}까지 ·{' '}
                  {exam?.isProctored ? '감독 녹화' : '감독 없음'}
                  <br />
                  이메일은 발송되지 않습니다. 링크를 복사해 직접 전달해 주세요.
                </small>
              </>
            )}
            {modal === 'person' && person && (
              <>
                {person.position && (
                  <p>
                    {person.position} · 서류 {person.screeningScore}점
                  </p>
                )}
                <div>
                  <h2>{person.name}</h2>
                  <small>
                    {personJob?.title} · {person.email || '이메일 없음'}
                  </small>
                </div>
                {invite ? (
                  <div className={s.row}>
                    {status(person)}
                    {applicant?.state === 'not-started' &&
                      !applicant.hasWithdrawn &&
                      applicant.inviteToken &&
                      personExam?.state === 'open' && (
                        <CopyInvitation
                          name={person.name}
                          token={applicant.inviteToken}
                        />
                      )}
                    {canProctor &&
                      personExam?.isProctored &&
                      applicant &&
                      applicant.state !== 'not-started' &&
                      !applicant.hasWithdrawn && (
                        <Link
                          href={createRecordHref(personExam.id, applicant.id)}
                        >
                          감독 기록 보기 ↗
                        </Link>
                      )}
                    {invite.state === 'completed' &&
                      !applicant?.hasWithdrawn && (
                        <Link
                          href={
                            '/company/exams/' +
                            invite.examId +
                            '/applicants/' +
                            invite.id
                          }
                        >
                          평가 결과 보기 ↗
                        </Link>
                      )}
                  </div>
                ) : (
                  options.length > 0 &&
                  !personJob?.closed && (
                    <label>
                      응시자 연결
                      <select name="invite">
                        <option value="">연결 안 함</option>
                        {options.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.name} · {i.id.slice(0, 8)}
                          </option>
                        ))}
                      </select>
                      <small>저장 후 연결을 변경할 수 없습니다.</small>
                    </label>
                  )
                )}
                <label>
                  전형 단계
                  <select
                    name="stage"
                    defaultValue={person.stage}
                    disabled={personJob?.closed}
                  >
                    {(personJob?.stages ?? stages).map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
                {!personJob?.closed && manages(personJob) && (
                  <label>
                    검토 메모
                    <textarea name="note" rows={3} maxLength={1500} />
                  </label>
                )}
                <section>
                  <h3>활동 기록</h3>
                  {events
                    .filter((e) => e.personId === person.id)
                    .map((e) => (
                      <div key={e.at} className={s.event}>
                        <small>
                          {e.author} ·{' '}
                          {new Date(e.at).toLocaleString('ko-KR', {
                            timeZone: 'Asia/Seoul',
                          })}
                        </small>
                        <p>{e.message}</p>
                      </div>
                    ))}
                </section>
              </>
            )}
            {error && <p role="alert">{error}</p>}
            {!personJob?.closed &&
              (modal !== 'person' || manages(personJob)) &&
              (modal !== 'add' || mode === 'direct') && (
                <button className={s.primary} disabled={busy || pending}>
                  {busy
                    ? '저장 중'
                    : modal === 'person'
                      ? '저장'
                      : modal === 'close'
                        ? job?.closed
                          ? '재개'
                          : '마감'
                        : titles[modal]}
                </button>
              )}
          </form>
        </Dialog>
      )}
    </main>
  );
}
