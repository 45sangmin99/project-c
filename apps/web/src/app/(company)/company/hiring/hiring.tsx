'use client';

import type { BatchMemo } from './agent-tools';
import {
  ScreeningSplit,
  createSplitPreview,
  matchesSplit,
  type SplitPreview,
} from './screening-split';
import { mailDraft, mailRecipients } from './agent-mail';
import { HiringAgent, MailEditor } from './hiring-agent';
import { ApplicantImport } from './applicant-import';
import { OpeningList, OpeningFields, type Opening } from './opening-list';
import {
  hiringStages,
  intakeStates,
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

import { AssessmentFlow } from './assessment-flow';
import { CopyInvitation } from '@/components/company/copy-invitation';
import type { CompanyExam } from '@/components/company/exam';
import { createRecordHref } from '@/components/proctoring/record-href';
import { canInvite, getInviteState } from './invite-state';
import { InviteStatus } from './invite-status';
import { Toast, type ToastMessage } from '@/components/ui/toast';
import { type Flow, type Entry } from './assessment-session';
import { RecordPaper } from './record-paper';
import { CandidateReview } from './candidate-review';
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

  const { jobs, people, events, exams, invites } = data;
  const scores = useMemo(
    () =>
      new Map(
        people.flatMap((p) =>
          p.screeningScore == null ? [] : [[p.id, p.screeningScore] as const],
        ),
      ),
    [people],
  );
  const notes = new Map(people.map((p) => [p.id, p.memo]));
  const sent = useMemo(() => {
    const names = new Map(data.rounds.map((r) => [r.id, r.title]));
    const result = new Map<string, Entry>();
    for (const e of data.entries)
      result.set(e.personId, { ...e, examName: names.get(e.roundId) });
    return result;
  }, [data]);
  const moved = new Set(
    people
      .filter((p) => p.stage === 'AI 평가' && !p.inviteId && !sent.has(p.id))
      .map((p) => p.id),
  );
  const [message, notify] = useState<ToastMessage | null>(null);
  const [threshold, setThreshold] = useState('');

  const [action, setAction] = useState<SelectionAction>();
  const [splitPreview, setSplitPreview] = useState<SplitPreview>();
  const [splitLetters, setSplitLetters] = useState<SplitPreview>();
  const splitSnapshots = useRef(
    new WeakMap<SplitPreview['split'], SplitPreview>(),
  );
  const [stagePreview, setStagePreview] = useState<{
    people: Person[];
    to: string;
    memo?: BatchMemo;
    remainingMemo?: BatchMemo;
    remaining?: Person[];
    afterMoveMail?: { subject: string; body: string };
    rejection?: { subject: string; body: string };
  }>();
  const [letter, setLetter] = useState<{
    jobId: string;
    draft: { subject: string; body: string };
    recipients: Person[];
  }>();
  const [reviewIds, reviewOnly] = useState<Set<string>>();
  const [undo, setUndo] = useState<Person[]>([]);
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
  const [targetId, setTargetId] = useState('');
  const formJob = targetId ? jobs.find((j) => j.id === targetId) : job;
  const linked = new Set(jobs.map((j) => j.examId));
  const available = exams.filter((e) => !linked.has(e.id));
  const taken = new Set(people.map((p) => p.inviteId));
  const remaining = invites.filter(
    (i) => i.examId === job?.examId && !taken.has(i.id),
  );
  const byInvite = new Map(invites.map((i) => [i.id, i]));
  const byJob = new Map(jobs.map((j) => [j.id, j]));
  const personRound = person && sent.get(person.id);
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
  const [selection, setCandidate] = useState<
    Person & { openApplication?: boolean }
  >();
  const candidate = selection && people.find((p) => p.id === selection.id);
  const [flow, setFlow] = useState<Flow>();
  const [mode, setMode] = useState<'direct' | 'csv' | 'api'>('direct');
  const isMember = data.members.some((member) => member.id === userId);
  const manages = (opening: typeof job) => !!opening && isMember;
  const applicantsUrl =
    '/api/company/recruiting/' + org + '/jobs/' + job?.id + '/applicants';
  const canSend =
    job && manages(job) && job.stages.includes('AI 평가') && !job.closed;
  const canCreateLinks = manages(job) && !job?.closed && exam?.state === 'open';
  const canMove =
    manages(job) &&
    !job?.closed &&
    job?.stages[0] === '서류' &&
    job.stages[1] === 'AI 평가';
  const tracked = pool.filter(
    (p) => sent.has(p.id) && ['AI 평가', '면접'].includes(p.stage),
  );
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

  type Batch = Extract<HiringAction, { type: 'batch' }>;
  function targets(list: Person[]) {
    return list.map(({ id, revision }) => ({ id, revision }));
  }
  async function batch(
    list: Person[],
    operation: Batch['operation'],
    note = '',
    previous?: string,
  ) {
    if (!list.length) return false;
    return !!(await save({
      type: 'batch',
      jobId: list[0].jobId,
      targets: targets(list),
      operation,
      note,
      previous,
    }));
  }
  async function send(start: string, end: string, roundId: string) {
    if (!job || flow?.mode !== 'send') return false;
    const ok = await save({
      type: 'assign',
      jobId: job.id,
      targets: targets(pool.filter((p) => recipients.has(p.id))),
      roundId,
      start: new Date(start).toISOString(),
      end: new Date(end).toISOString(),
    });
    if (!ok) return false;
    setFlow(undefined);
    anchor.current = null;
    check(new Set());
    filterBy('');
    notify({ tone: 'success', text: recipients.size + '명 평가 배정 완료' });
    return true;
  }
  function remind(ids: string[]) {
    const selected = new Set(ids);
    return batch(
      tracked.filter((p) => selected.has(p.id)),
      'remind',
    );
  }
  async function confirmInterview(ids: string[]) {
    const chosen = new Set(ids);
    if (!job) return false;
    const changed = graded.filter(
      (p) => chosen.has(p.id) !== (p.stage === '면접'),
    );
    if (!changed.length) return true;
    const ok = !!(await save({
      type: 'batch',
      operation: 'interview',
      note: '',
      jobId: job.id,
      targets: targets(changed),
      interviews: changed.filter((p) => chosen.has(p.id)).map((p) => p.id),
    }));
    if (ok) {
      check(new Set());
      filterBy('');
      notify({
        tone: 'success',
        text: chosen.size + '명 면접 대상자 선정 완료',
      });
    }
    return ok;
  }
  const valid = /^\d{1,3}$/.test(threshold) && Number(threshold) <= 100;
  const [checks, check] = useState(new Set<string>());
  const [filter, filterBy] = useState('');
  const boardRef = useRef<HTMLDivElement>(null);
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
    if (p.stage === '처우협의') return '처우협의 중';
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
    if (p.stage === '처우협의') return '처우협의';
    if (p.stage.includes('면접')) return '면접 진행';
    return '';
  }
  // 합격과 불합격은 최종 결과로 보존하고 진행 중인 단계만 보드에 표시한다.
  const boardStages = stages.filter(
    (name) => name !== '불합격' && name !== '합격',
  );
  const visible = displayed.filter(
    (p) =>
      (view !== 'board' || boardStages.includes(p.stage)) &&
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
      ['AI 평가', '면접', '처우협의'].includes(p.stage)
    )
      return entry.report?.total;
  }
  function groupFor(t: string) {
    return visible
      .filter((p) => p.stage === t)
      .sort((a, b) =>
        ['서류', 'AI 평가', '면접', '처우협의'].includes(t)
          ? (cardScore(b) ?? -1) - (cardScore(a) ?? -1)
          : Number(moved.has(b.id)) - Number(moved.has(a.id)),
      );
  }
  const profile = candidate?.hasProfile;
  const peerMap =
    candidate && reviewIds ? new Map(pool.map((p) => [p.id, p])) : undefined;
  const peers = candidate
    ? reviewIds && peerMap
      ? Array.from(reviewIds).flatMap((id) => peerMap.get(id) ?? [])
      : (view === 'board' ? groupFor(candidate.stage) : visible).filter(
          (p) => p.stage === candidate.stage && p.hasProfile,
        )
    : [];
  const position = peers.findIndex((p) => p.id === candidate?.id);
  const round = candidate && sent.get(candidate.id);
  const report = round?.report ?? undefined;
  const picked = visible.filter((p) => checks.has(p.id));
  const screened = picked.filter((p) => p.stage === '서류');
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
  const reviewable = target;
  const candidateInvite = byInvite.get(candidate?.inviteId ?? '');

  async function confirmSplit() {
    const plan = splitPreview;
    if (!plan || !job || job.id !== plan.jobId || busy || pending || !canMove)
      return;
    setSplitPreview(undefined);
    if (!matchesSplit(plan, pool) || !job.stages.includes('면접')) {
      notify({
        tone: 'info',
        text: '지원자 정보가 변경되었습니다. 다시 확인해 주세요.',
      });
      return;
    }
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
          to: '면접 및 AI 평가',
          interview: targets(plan.interview),
          assessment: targets(plan.assessment),
          remaining: targets([...plan.review, ...plan.rest]),
        }),
      });
      if (!response.ok) {
        notify({
          tone: 'info',
          text:
            response.status === 409
              ? '지원자 정보가 변경되었습니다. 새로고침 후 다시 확인해 주세요.'
              : '전형을 변경하지 못했어요. 공고와 기업 소속을 확인해 주세요.',
        });
        return;
      }
      anchor.current = null;
      check(new Set());
      setThreshold('');
      filterBy('');
      setQ('');
      hide();
      if (
        plan.split.interviewMail ||
        (plan.split.rejectionMail && plan.rest.length)
      )
        setSplitLetters(plan);
      notify({
        tone: 'success',
        text:
          '면접 ' +
          plan.interview.length +
          '명 · AI 평가 ' +
          plan.assessment.length +
          '명 이동 완료',
      });
      start(() => router.refresh());
    } catch {
      notify({ tone: 'info', text: '새로고침 후 이동 여부를 확인하세요.' });
    } finally {
      setBusy(false);
    }
  }

  async function confirmStage() {
    if (!stagePreview || !job || !manages(job) || job.closed || busy || pending)
      return;
    const { people: rows, to } = stagePreview;
    if (
      !rows.length ||
      !job.stages.includes(to) ||
      rows.some((p) => p.jobId !== job.id)
    )
      return;
    if (
      [...rows, ...(stagePreview.remaining ?? [])].some(
        (p) =>
          !pool.some(
            (current) =>
              current.id === p.id &&
              current.stage === p.stage &&
              current.revision === p.revision,
          ),
      )
    ) {
      setStagePreview(undefined);
      notify({
        tone: 'info',
        text: '지원자 정보가 변경되었습니다. 다시 확인해 주세요.',
      });
      return;
    }
    setStagePreview(undefined);
    if (stagePreview.memo) {
      if (to === 'AI 평가' && destinations(rows).includes(to))
        return move(
          rows,
          stagePreview.memo,
          stagePreview.remainingMemo,
          stagePreview,
        );
      notify({
        tone: 'info',
        text: '전형이 변경되었습니다. 명단을 다시 확인해 주세요.',
      });
      return;
    }
    if (to !== '합격') return changeStage(rows, to, stagePreview);
    const person = rows[0];
    if (
      rows.length === 1 &&
      (await save({
        type: 'update',
        personId: person.id,
        revision: person.revision,
        stage: to,
        inviteId: person.inviteId,
        note: '',
      }))
    ) {
      check(new Set());
      anchor.current = null;
      filterBy('');
      notify({ tone: 'success', text: person.name + '님 최종 합격 처리 완료' });
    }
  }
  async function saveAction(note: string) {
    if (!action) return;
    const reject = action.title === '불합격 처리';
    if (!(await batch(action.people, reject ? 'reject' : 'append', note)))
      return;
    if (reject) {
      setUndo(action.people.map((p) => ({ ...p, revision: p.revision + 1 })));
      check(new Set());
      anchor.current = null;
    }
    setAction(undefined);
  }
  const linkable = canCreateLinks
    ? target.filter((p) => canInvite(p, stages))
    : [];
  const eligible = target.filter((p) => p.stage === '서류');
  const pendingIds = target
    .filter((p) => moved.has(p.id) && !sent.has(p.id))
    .map((p) => p.id);
  const hasSent = target.some((p) => sent.has(p.id));
  const [drag, setDrag] = useState<{
    people: Person[];
    destinations: string[];
    over?: string;
  }>();
  function destinations(list: Person[]) {
    if (!job || job.closed || !manages(job) || busy || pending || !list.length)
      return [];
    const from = list[0].stage;
    const index = boardStages.indexOf(from);
    if (index < 0 || list.some((p) => p.jobId !== job.id || p.stage !== from))
      return [];
    return boardStages.filter((to, i) => {
      if (from === '서류' && to === '면접') return i > index;
      if (i === index || i > index + 1) return false;
      if (from === '서류' && to === 'AI 평가' && canMove) return true;
      if (
        i > index &&
        from === 'AI 평가' &&
        list.some(
          (p) =>
            sent.get(p.id)?.state !== '채점 완료' &&
            byInvite.get(p.inviteId ?? '')?.state !== 'completed',
        )
      )
        return false;
      if (list.length === 1) return true;
      if (from === 'AI 평가' && to === '서류') return true;
      return (
        ((from === '면접' && to === 'AI 평가') ||
          (from === 'AI 평가' && to === '면접')) &&
        list.every((p) => sent.get(p.id)?.state === '채점 완료')
      );
    });
  }
  function backwards(list: Person[]) {
    if (!list.length) return [];
    const from = boardStages.indexOf(list[0].stage);
    return destinations(list)
      .filter((to) => boardStages.indexOf(to) < from)
      .reverse();
  }
  async function changeStage(
    list: Person[],
    to: string,
    preview?: typeof stagePreview,
  ) {
    if (!job || !destinations(list).includes(to)) return;
    const first = list[0];
    if (first.stage === '서류' && to === 'AI 평가' && canMove)
      return move(list, undefined, undefined, preview);
    const interviewPair =
      (first.stage === '면접' && to === 'AI 평가') ||
      (first.stage === 'AI 평가' && to === '면접');
    // Clearing the interview selection preserves the completed assessment.
    const ok =
      (first.stage === '서류' && to === '면접') ||
      (interviewPair &&
        list.every((p) => sent.get(p.id)?.state === '채점 완료'))
        ? await save({
            type: 'batch',
            operation: 'interview',
            jobId: job.id,
            targets: targets(list),
            interviews: to === '면접' ? list.map((p) => p.id) : [],
            note: '',
          })
        : first.stage === 'AI 평가' && to === '서류'
          ? await batch(list, 'return')
          : await save({
              type: 'update',
              personId: first.id,
              revision: first.revision,
              stage: to,
              inviteId: first.inviteId,
              note: '',
            });
    if (ok) {
      if (preview?.afterMoveMail)
        setLetter({
          jobId: job.id,
          draft: preview.afterMoveMail,
          recipients: list,
        });
      check(new Set());
      anchor.current = null;
      filterBy('');
      hide();
      notify({
        tone: 'success',
        text: list.length.toLocaleString('ko-KR') + '명 ' + to + ' 단계로 이동',
      });
    }
  }
  async function move(
    group: Person[],
    memo?: BatchMemo,
    remainingMemo?: BatchMemo,
    preview?: typeof stagePreview,
  ) {
    if (!canMove || !group.length || busy || pending) return;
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
          memo,
          remainingMemo,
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
                : '기업 소속과 로그인 상태를 확인하세요.',
        });
        return;
      }
      if (preview?.afterMoveMail && job)
        setLetter({
          jobId: job.id,
          draft: preview.afterMoveMail,
          recipients: group,
        });
      if (preview?.rejection && preview.remaining && job)
        setLetter({
          jobId: job.id,
          draft: preview.rejection,
          recipients: preview.remaining,
        });
      notify({
        tone: 'success',
        text:
          group.length.toLocaleString('ko-KR') +
          '명 AI 평가로 이동' +
          (memo
            ? ' · ' +
              (memo.personIds.length + (remainingMemo?.personIds.length ?? 0)) +
              '명 메모 반영'
            : ''),
      });
      start(() => router.refresh());
    } catch {
      notify({ tone: 'info', text: '새로고침 후 이동 여부를 확인하세요.' });
      return;
    } finally {
      setBusy(false);
    }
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
  function show(m: Modal, p?: Person, id = '', target?: Opening) {
    setTargetId(target?.id ?? '');
    const editing = target ?? job;
    if (p && p.hasProfile) {
      reviewOnly(undefined);
      setCandidate(p);
      return;
    }
    setError('');
    if (m === 'open' || m === 'edit')
      setPipeline(
        m === 'edit' && editing
          ? editing.stages.slice(0, -2)
          : [...hiringStages.slice(0, -2), '처우협의'],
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
        const failure =
          response.status === 409 && action.type === 'invite'
            ? '이미 링크를 만든 지원자가 있거나, 응시 기간이 끝났거나, 초대가 1,000명을 넘습니다. 새로고침 후 다시 선택해 주세요.'
            : response.status === 409
              ? '중복된 항목이 있거나 다른 담당자가 수정했습니다. 새로고침 후 확인해 주세요.'
              : response.status === 400
                ? '입력 내용을 확인해 주세요.'
                : '저장할 수 없습니다. 로그인과 기업 권한을 확인해 주세요.';
        setError(failure);
        notify({ tone: 'info', text: failure });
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
      return String(id);
    } catch {
      notify({ tone: 'info', text: '연결이 끊겼습니다.' });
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
      intake: intakeStates.find((t) => t === value('intake')) ?? null,
      department: value('department'),
      experience: value('experience'),
      employment: value('employment'),
      idealCandidate: value('idealCandidate'),
      ownerId: value('ownerId') || null,
      reviewerId: value('reviewerId') || null,
      stages: [...pipeline.map((t) => t.trim()), '합격', '불합격'],
    };
    if (modal === 'open' || modal === 'edit') {
      if (!pipelineSchema.safeParse(settings.stages).success)
        return setError('전형 이름은 빈칸이나 중복 없이 입력해 주세요.');
      if (modal === 'edit' && formJob) {
        const used = people.find(
          (p) => p.jobId === formJob.id && !settings.stages.includes(p.stage),
        );
        if (used)
          return setError(
            used.stage +
              ' 단계에 지원자가 있습니다. 지원자를 먼저 이동해 주세요.',
          );
        if (
          (formJob.planId || formJob.examId) &&
          !settings.stages.includes('AI 평가')
        )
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
    if (modal === 'edit' && formJob)
      return save({
        type: 'edit',
        ...settings,
        revision: formJob.revision,
        jobId: formJob.id,
        title: value('title'),
        description: value('description'),
        previousTitle: formJob.title,
        previousDescription: formJob.description,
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
    if (!formJob) return;
    const jobId = formJob.id;
    if (modal === 'add')
      return save({
        type: 'add',
        jobId,
        name: value('name'),
        applicationText: value('applicationText'),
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
      return save({ type: 'close', jobId, closed: !formJob.closed });
  }
  const personJob = byJob.get(person?.jobId ?? '');
  const options = invites.filter(
    (i) => i.examId === personJob?.examId && !taken.has(i.id),
  );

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
              {exam && exam.applicants.length > 0 && (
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
              {manages(job) && (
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
                  key={job.id}
                  rounds={data.rounds.filter((r) => r.jobId === job.id)}
                  savePlan={(definition) =>
                    save({ type: 'round', jobId: job.id, definition })
                  }
                  busy={busy || pending}
                  error={error}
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
        <OpeningList
          jobs={jobs}
          closed={closed}
          onTab={setClosed}
          onOpen={(id) => go('board', id)}
          canManage={(j) => manages(j)}
          onManage={(j, m) => show(m, undefined, '', j)}
        />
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

              {manages(job) &&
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
          <div className={job ? s.agentWorkspace : s.workspace}>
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
                {view === 'board' && threshold && (
                  <button
                    className={s.btn}
                    onClick={() => {
                      setThreshold('');
                      check(new Set());
                      anchor.current = null;
                    }}
                  >
                    서류 {threshold}점 이상 ×
                  </button>
                )}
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
                {view === 'list' && (
                  <span>{visible.length.toLocaleString('ko-KR')}명</span>
                )}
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
                    onClick={async () => {
                      if (await batch(undo, 'restore', '', undo[0].stage))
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
                manages(job) &&
                !job?.closed &&
                picked.length > 0 && (
                  <div className={s.selection}>
                    <b>{picked.length.toLocaleString('ko-KR')}명 선택됨</b>
                    {backwards(picked).map((to) => (
                      <button
                        type="button"
                        className={s.btn}
                        key={to}
                        onClick={() => void changeStage(picked, to)}
                      >
                        <IconArrowBackUp size={16} />
                        {to}로 되돌리기
                      </button>
                    ))}
                    {canMove && screened.length > 0 && (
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
                        평가 배정 ({waiting.length.toLocaleString('ko-KR')}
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
                  ref={boardRef}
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
                      <section
                        key={t}
                        data-drop={
                          drag?.destinations.includes(t)
                            ? drag.over === t
                              ? 'over'
                              : 'ready'
                            : undefined
                        }
                        onDragOver={(e) => {
                          if (!drag || !drag.destinations.includes(t)) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          if (drag.over !== t) setDrag({ ...drag, over: t });
                        }}
                        onDragLeave={(e) => {
                          if (
                            drag?.destinations.includes(t) &&
                            drag.over === t &&
                            !e.currentTarget.contains(
                              e.relatedTarget as Node | null,
                            )
                          )
                            setDrag({ ...drag, over: undefined });
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDrag(undefined);
                          if (drag?.destinations.includes(t))
                            void changeStage(drag.people, t);
                        }}
                      >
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
                          <span>
                            {drag?.destinations.includes(t)
                              ? '+' +
                                drag.people.length.toLocaleString('ko-KR') +
                                '명'
                              : group.length.toLocaleString('ko-KR')}
                          </span>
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
                              draggable={destinations([p]).length > 0}
                              onDragStart={(e) => {
                                const list = checks.has(p.id)
                                  ? group.filter((item) => checks.has(item.id))
                                  : [p];
                                const allowed = destinations(list);
                                if (!allowed.length) {
                                  e.preventDefault();
                                  notify({
                                    tone: 'info',
                                    text: '선택한 지원자가 함께 이동할 수 있는 전형이 없습니다.',
                                  });
                                  return;
                                }
                                e.dataTransfer.effectAllowed = 'move';
                                e.dataTransfer.setData(
                                  'application/x-sphinx-stage',
                                  'move',
                                );
                                setDrag({
                                  people: list,
                                  destinations: allowed,
                                });
                              }}
                              onDragEnd={() => setDrag(undefined)}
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
                                className={s.scoreCard}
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
                                <b title={p.name}>{p.name}</b>
                                {job && cardScore(p) !== undefined && (
                                  <span>{cardScore(p)}점</span>
                                )}
                                <small>
                                  {job ? p.position : byJob.get(p.jobId)?.title}
                                </small>
                              </button>
                              <button
                                type="button"
                                className={s.cardMenu}
                                aria-label={p.name + ' 지원자 메뉴'}
                                onClick={(e) => context(e, t, p)}
                              >
                                <IconDots size={16} aria-hidden />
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
              <HiringAgent
                key={job.id}
                org={org}
                job={job}
                people={pool}
                organization={{ jobs, people, events }}
                entries={sent}
                state={status}
                selected={new Set(picked.map((p) => p.id))}
                selectRanked={(ids) => {
                  if (view === 'list')
                    window.history.replaceState(
                      null,
                      '',
                      '?' +
                        new URLSearchParams({
                          org,
                          view: 'board',
                          job: job.id,
                        }),
                    );
                  setQ('');
                  setThreshold('');
                  filterBy('');
                  anchor.current = null;
                  check(new Set(ids));
                  requestAnimationFrame(() => boardRef.current?.scrollTo(0, 0));
                }}
                manage={manages(job) && !job.closed}
                reviewDraft={(draft) => {
                  if (!canSend)
                    return notify({
                      tone: 'info',
                      text: '기업 구성원만 평가를 연결할 수 있어요.',
                    });
                  setFlow({ mode: 'send', ids: [], draft });
                }}
                review={(p, ids, openApplication) => {
                  reviewOnly(new Set(ids));
                  setCandidate({ ...p, openApplication });
                }}
                execute={(operation, rows, text, destination, batch) => {
                  const warn = (text: string) => notify({ tone: 'info', text });
                  if (operation === 'csv')
                    return downloadSelection(rows, scores);
                  if (operation === 'select') {
                    const shown = new Set(visible.map((p) => p.id));
                    if (rows.some((p) => !shown.has(p.id)))
                      return warn(
                        '현재 보드에서 보이는 지원자만 선택할 수 있어요. 필터와 전형을 확인해 주세요.',
                      );
                    check(new Set(rows.map((p) => p.id)));
                    anchor.current = null;
                    return;
                  }
                  if (!manages(job) || job.closed || busy || pending) return;
                  if (batch?.split) {
                    if (
                      operation !== 'move' ||
                      !canMove ||
                      !job.stages.includes('면접')
                    )
                      return warn(
                        '현재 공고에서는 면접과 AI 평가로 이동할 수 없어요.',
                      );
                    const plan =
                      splitSnapshots.current.get(batch.split) ??
                      createSplitPreview(
                        job.id,
                        pool,
                        batch.split,
                        batch.details,
                      );
                    if (
                      !plan ||
                      plan.jobId !== job.id ||
                      !matchesSplit(plan, pool)
                    )
                      return warn(
                        '서류 전형 명단이 바뀌었어요. 다시 확인해 주세요.',
                      );
                    splitSnapshots.current.set(batch.split, plan);
                    setSplitPreview(plan);
                    return;
                  }
                  if (operation === 'accept') {
                    if (
                      rows.length !== 1 ||
                      rows[0].stage === '합격' ||
                      !job.stages.includes('합격')
                    )
                      return warn(
                        '최종 합격 처리할 지원자 한 명을 확인해 주세요.',
                      );
                    setStagePreview({ people: rows, to: '합격' });
                    return;
                  }
                  if (operation === 'interview' || operation === 'move') {
                    const to =
                      destination ??
                      (operation === 'interview' ? '면접' : 'AI 평가');
                    if (!destinations(rows).includes(to))
                      return warn(
                        '현재 전형과 평가 상태를 확인해 주세요. 선택한 지원자를 ' +
                          to +
                          ' 단계로 이동할 수 없습니다.',
                      );
                    const remainingIds = new Set(
                      batch?.remainingMemo?.personIds ??
                        batch?.rejectionIds ??
                        [],
                    );
                    const remaining = pool.filter(
                      (p) => remainingIds.has(p.id) && p.stage === '서류',
                    );
                    if (
                      remaining.length !== remainingIds.size ||
                      rows.some((p) => remainingIds.has(p.id))
                    )
                      return warn(
                        '서류 전형 명단이 바뀌었어요. 다시 확인해 주세요.',
                      );
                    setStagePreview({
                      people: rows,
                      to,
                      afterMoveMail: batch?.afterMoveMail,
                      memo: batch?.batchMemo,
                      remainingMemo: batch?.remainingMemo,
                      remaining,
                      rejection: batch?.rejectionIds?.length
                        ? mailDraft(
                            job.title,
                            remaining,
                            {
                              people: pool,
                              selected: new Set(),
                              entries: sent,
                              state: status,
                            },
                            '서류탈락',
                          )
                        : undefined,
                    });
                    return;
                  }
                  if (operation === 'invite') {
                    if (rows.some((p) => !moved.has(p.id)))
                      return warn(
                        'AI 평가 전형에서 초대 전인 지원자만 배정할 수 있어요.',
                      );
                    launch(rows.map((p) => p.id));
                  }
                  if (operation === 'note')
                    setAction({
                      title: '평가 메모 추가',
                      people: rows,
                      initial: text,
                    });
                  if (operation === 'reject') {
                    if (rows.some((p) => p.stage === '불합격'))
                      return warn(
                        '이미 불합격 처리된 지원자가 포함되어 있어요.',
                      );
                    setAction({ title: '불합격 처리', people: rows });
                  }
                }}
                applyScore={
                  view === 'board' && canMove
                    ? (score) => {
                        setThreshold(String(score));
                        setQ('');
                        filterBy('');
                        check(new Set());
                        anchor.current = null;
                      }
                    : undefined
                }
              />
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
          if (e.target instanceof HTMLInputElement) return;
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
            {canMove && menu.stage === '서류' && !menu.person && (
              <label className={s.scoreFilter}>
                서류
                <input
                  aria-label="서류 통과 기준 점수"
                  type="number"
                  min={0}
                  max={100}
                  value={threshold}
                  onChange={(e) => {
                    setThreshold(e.target.value);
                    anchor.current = null;
                    check(new Set());
                  }}
                />
                점 이상
              </label>
            )}
            {canMove && menu.stage === '서류' && !menu.person && valid && (
              <small className={s.cutoff} aria-live="polite">
                이동 가능 {eligible.length.toLocaleString('ko-KR')}명 중{' '}
                {Number(threshold)}점{' '}
                {eligible
                  .filter((p) => scores.get(p.id) === Number(threshold))
                  .length.toLocaleString('ko-KR')}
                명
              </small>
            )}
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
            {(menu.person || chosen.length > 0) &&
              [
                ...backwards(target),
                ...destinations(target).filter(
                  (to) =>
                    boardStages.indexOf(to) > boardStages.indexOf(menu.stage),
                ),
              ].map((to) => {
                if (menu.stage === '서류' && to === 'AI 평가' && canMove)
                  return null;
                const back =
                  boardStages.indexOf(to) < boardStages.indexOf(menu.stage);
                return (
                  <button
                    key={to}
                    className={s.action}
                    onClick={() => void changeStage(target, to)}
                  >
                    {back ? <IconArrowBackUp /> : <IconArrowRight />}
                    {to}
                    {back ? '로 되돌리기' : ' 단계로 이동'}
                    <em>{target.length.toLocaleString('ko-KR')}명</em>
                  </button>
                );
              })}
            {canSend &&
              menu.stage === 'AI 평가' &&
              !menu.person &&
              !chosen.length &&
              backwards(target).includes('서류') && (
                <button
                  className={s.action}
                  onClick={() => void changeStage(target, '서류')}
                >
                  <IconArrowBackUp />
                  서류로 되돌리기
                  <em>{target.length.toLocaleString('ko-KR')}명</em>
                </button>
              )}
            {canSend && menu.stage === 'AI 평가' && pendingIds.length > 0 && (
              <>
                <button className={s.action} onClick={() => launch(pendingIds)}>
                  <IconMailForward />
                  평가 배정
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
      {splitPreview && job?.id === splitPreview.jobId && manages(job) && (
        <Dialog
          title="면접 및 AI 평가 이동 확인"
          close={() => setSplitPreview(undefined)}
        >
          <ScreeningSplit
            plan={splitPreview}
            close={() => setSplitPreview(undefined)}
            confirm={() => void confirmSplit()}
            disabled={busy || pending || !canMove}
          />
        </Dialog>
      )}
      {splitLetters && job?.id === splitLetters.jobId && manages(job) && (
        <Dialog title="전형 안내 메일" close={() => setSplitLetters(undefined)}>
          {[
            {
              title: '면접 안내',
              purpose: '면접',
              enabled: splitLetters.split.interviewMail,
              recipients: splitLetters.interview,
            },
            {
              title: '서류 탈락 안내',
              purpose: '서류탈락',
              enabled: splitLetters.split.rejectionMail,
              recipients: splitLetters.rest,
            },
          ].map(({ title, purpose, enabled, recipients }) => {
            if (!enabled || !recipients.length) return null;
            const { addresses } = mailRecipients(recipients);
            return (
              <section key={purpose} className={s.basicReview}>
                <h3>
                  {title} · {recipients.length}명
                </h3>
                <MailEditor
                  recipientCount={recipients.length}
                  addresses={addresses}
                  initial={mailDraft(
                    job.title,
                    recipients,
                    {
                      people: pool,
                      selected: new Set(),
                      entries: sent,
                      state: status,
                    },
                    purpose,
                  )}
                  summary={'유효한 수신 주소 ' + addresses.length + '개'}
                />
              </section>
            );
          })}
        </Dialog>
      )}
      {letter && job?.id === letter.jobId && manages(job) && (
        <Dialog title="전형 안내 메일" close={() => setLetter(undefined)}>
          <MailEditor
            recipientCount={letter.recipients.length}
            initial={letter.draft}
            addresses={mailRecipients(letter.recipients).addresses}
            summary={`대상 ${letter.recipients.length}명 · 유효한 수신 주소 ${mailRecipients(letter.recipients).addresses.length}개`}
          />
        </Dialog>
      )}
      {stagePreview && (
        <Dialog
          title={
            stagePreview.to === '합격'
              ? '최종 합격 처리'
              : stagePreview.to + '로 이동'
          }
          close={() => setStagePreview(undefined)}
        >
          <div className={s.basicReview}>
            <p>
              {stagePreview.to === '합격'
                ? stagePreview.people[0].name +
                  '님의 상태를 ' +
                  stagePreview.people[0].stage +
                  '에서 최종 합격으로 변경합니다.'
                : stagePreview.people[0].stage +
                  ' 전형 지원자 ' +
                  stagePreview.people.length +
                  '명을 ' +
                  stagePreview.to +
                  '로 이동합니다.'}
            </p>
            {stagePreview.afterMoveMail && (
              <p>
                이동이 완료되면 같은 {stagePreview.people.length}명에게 보낼
                안내 메일 초안을 엽니다.
              </p>
            )}
            {stagePreview.memo && (
              <p>
                이 중 <strong>{stagePreview.memo.personIds.length}명</strong>의
                기존 메모에 “{stagePreview.memo.text}”를 추가합니다.
              </p>
            )}
            {stagePreview.remainingMemo && (
              <p>
                서류에 남는{' '}
                <strong>{stagePreview.remainingMemo.personIds.length}명</strong>
                에게 “{stagePreview.remainingMemo.text}” 메모를 추가합니다.
              </p>
            )}
            {stagePreview.rejection && stagePreview.remaining && (
              <p>
                서류에 남는 <strong>{stagePreview.remaining.length}명</strong>의
                탈락 메일 초안을 엽니다.{' '}
                {mailRecipients(stagePreview.remaining).addresses.length
                  ? '발송 전 수신 주소를 확인해 주세요.'
                  : '초안을 확인한 뒤 모의 발송할 수 있어요.'}
              </p>
            )}
            {!!stagePreview.remaining?.length && (
              <details>
                <summary>서류에 남는 지원자 확인</summary>
                <div style={{ maxHeight: 150, overflowY: 'auto' }}>
                  {stagePreview.remaining.map((p) => (
                    <p key={p.id}>
                      {p.name} · {p.position} · 서류 {p.screeningScore}점
                    </p>
                  ))}
                </div>
              </details>
            )}
            <div style={{ maxHeight: 220, overflowY: 'auto' }}>
              {stagePreview.people.map((p) => (
                <p key={p.id}>
                  {stagePreview.memo?.personIds.includes(p.id) && (
                    <strong>메모 추가 · </strong>
                  )}
                  {p.name} · {p.position}{' '}
                  {p.screeningScore != null &&
                    '서류 ' + p.screeningScore + '점'}
                  {sent.get(p.id)?.report &&
                    ' · AI ' + sent.get(p.id)?.report?.total + '점'}
                </p>
              ))}
            </div>
            <div className={s.row}>
              <button
                className={s.btn}
                onClick={() => setStagePreview(undefined)}
              >
                취소
              </button>
              <button
                className={s.primary}
                disabled={busy || pending}
                onClick={() => void confirmStage()}
              >
                {stagePreview.to === '합격'
                  ? '최종 합격 확정'
                  : stagePreview.people.length +
                    '명 이동' +
                    (stagePreview.memo ? ' 및 메모 반영' : '') +
                    (stagePreview.rejection ? ' 후 초안 열기' : '')}
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {action && (
        <Dialog title={action.title} close={() => setAction(undefined)}>
          <ActionForm action={action} save={saveAction} />
        </Dialog>
      )}
      {candidate && !profile && position >= 0 && (
        <Dialog title={candidate.name} close={() => setCandidate(undefined)}>
          <RecordPaper
            initialApplication={selection?.openApplication}
            key={candidate.id}
            org={org}
            person={candidate}
            invite={candidateInvite}
            assessmentStatus={status(candidate)}
            report={report}
            examName={exams.find((e) => e.id === candidateInvite?.examId)?.name}
          />
          <div className={s.basicReview}>
            <small>
              {candidate.stage} · {position + 1} / {peers.length}
            </small>
            {candidate.email && <p>{candidate.email}</p>}
            {scores.has(candidate.id) && (
              <b>서류 {scores.get(candidate.id)}점</b>
            )}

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
          initialApplication={selection?.openApplication}
          key={candidate.id}
          name={candidate.name}
          stage={candidate.stage}
          assessmentStatus={
            round?.state ??
            (candidate.stage === 'AI 평가' ? '초대 전' : undefined)
          }
          title={byJob.get(candidate.jobId)?.title ?? ''}
          url={
            '/api/company/recruiting/' +
            org +
            '/jobs/' +
            candidate.jobId +
            '/applicants/' +
            candidate.id
          }
          score={candidate.screeningScore}
          previewRubric={
            'previewRubric' in candidate && candidate.previewRubric === true
          }
          index={position}
          count={peers.length}
          navigate={(delta) => setCandidate(peers[position + delta])}
          close={() => setCandidate(undefined)}
          note={notes.get(candidate.id) ?? ''}
          saveNote={(text) => batch([candidate], 'memo', text)}
          report={report}
          actionLabel={
            candidate.stage === '서류'
              ? 'AI 평가로 이동'
              : round?.state === '채점 완료'
                ? '평가 결과 비교'
                : round?.start
                  ? '응시 현황'
                  : '평가 배정'
          }
          action={
            canSend &&
            (candidate.stage === '서류'
              ? canMove
              : !!round || moved.has(candidate.id))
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
          {modal === 'person' && person && (
            <RecordPaper
              key={person.id + ':' + person.inviteId}
              org={org}
              person={person}
              invite={invite}
              assessmentStatus={status(person)}
              report={personRound?.report ?? undefined}
              examName={exams.find((e) => e.id === invite?.examId)?.name}
            />
          )}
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
                        ? formJob?.title
                        : available.find((e) => e.id === examId)?.name
                    }
                  />
                </label>
                <OpeningFields job={modal === 'edit' ? formJob : undefined} />
                <label>
                  직무 설명
                  <textarea
                    defaultValue={modal === 'edit' ? formJob?.description : ''}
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
                    defaultValue={
                      modal === 'edit' ? formJob?.idealCandidate : ''
                    }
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
                            ? formJob?.[key]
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
                    <p>기업 구성원 계정으로 로그인하세요.</p>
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
                <label>
                  지원서 내용 (선택)
                  <textarea rows={7} name="applicationText" maxLength={12000} />
                </label>
              </>
            )}
            {modal === 'close' && (
              <p>
                <strong>{formJob?.title}</strong>
                <br />
                {formJob?.closed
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
                <div>
                  <h2>{person.name}</h2>
                  <small>{personJob?.title}</small>
                </div>
                {notes.get(person.id) && (
                  <p style={{ whiteSpace: 'pre-wrap' }}>
                    {notes.get(person.id)}
                  </p>
                )}
                {!invite && (moved.has(person.id) || sent.has(person.id)) && (
                  <button
                    type="button"
                    className={s.btn}
                    onClick={() => {
                      setModal(null);
                      if (job?.id !== person.jobId) go('board', person.jobId);
                      else launch([person.id]);
                    }}
                  >
                    AI 평가 관리
                  </button>
                )}
                {person.screeningScore != null && (
                  <div className={s.row}>
                    서류 점수 <strong>{person.screeningScore}점</strong>
                  </div>
                )}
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
                        ? formJob?.closed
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
