'use client';

import {
  IconArrowLeft,
  IconArrowRight,
  IconBrandGithub,
  IconChevronLeft,
  IconClock,
  IconDeviceDesktop,
  IconX,
} from '@tabler/icons-react';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { GuideInfo } from '../../problems/practice-exams';
import { Button, ButtonLink, IconButton } from '../../ui/button';
import type { WorkspaceProgress } from './early-workspace';
import { WORKSPACE_STEPS } from './workspace-steps';
import styles from './practice-guide.module.css';

interface EntryOptions {
  readonly detailHref?: string;
  readonly examHref?: string;
  readonly practiceHref?: string;
  readonly checkingAttempt: boolean;
  readonly resuming: boolean;
}

interface PreparedOptions {
  readonly exam: boolean;
  readonly workspace: WorkspaceProgress;
  readonly retry: () => void;
  readonly onStart: () => void;
  readonly starting: boolean;
  readonly error: string | null;
}

type GuideProps = {
  readonly info: GuideInfo;
  readonly onDismiss: () => void;
} & (
  | { readonly entry: EntryOptions; readonly prepared?: never }
  | { readonly prepared: PreparedOptions; readonly entry?: never }
);

const STEPS = ['응시 설정', '과제 소개', '응시 안내', '평가 기준'];

function WorkspaceBar({ progress }: { readonly progress?: WorkspaceProgress }) {
  const max = WORKSPACE_STEPS.length + 1;
  const stage = progress?.phase === 'preparing' ? progress.stage : undefined;
  const index = WORKSPACE_STEPS.findIndex((item) => item.stage === stage);
  const value = progress?.phase === 'ready' ? max : index >= 0 ? index + 1 : 0;
  const label =
    progress?.phase === 'ready'
      ? '워크스페이스 준비 완료'
      : progress?.phase === 'preparing'
        ? index >= 0
          ? WORKSPACE_STEPS[index].doing
          : progress.message
        : progress
          ? '준비 상태 확인 필요'
          : '응시 환경 비활성';
  const pending = progress?.phase === 'preparing';
  return (
    <div className={styles.workspaceBar}>
      <div
        role="progressbar"
        aria-label="워크스페이스 준비"
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={pending && !value ? undefined : value}
        aria-valuetext={label}
        data-pending={pending}
        className={styles.track}
      >
        <span style={{ width: (value / max) * 100 + '%' }} />
      </div>
      <span role="status">{label}</span>
    </div>
  );
}

function Employer({ info }: { readonly info: GuideInfo }) {
  return (
    <div>
      <div className={styles.company}>
        <Image src={info.logo} alt="" width={48} height={48} />
        {info.company}
      </div>
      <div className={styles.role}>
        {info.role}
        {info.minutes && (
          <span>
            <IconClock size={18} aria-hidden />
            {info.minutes}분
          </span>
        )}
      </div>
    </div>
  );
}

function Instructions({
  info,
  exam,
}: {
  readonly info: GuideInfo;
  readonly exam: boolean;
}) {
  return (
    <>
      <p className={styles.subtitle}>
        {info.company} {info.series} 기출 전형의 진행 방식입니다.
      </p>
      {info.instructions.map(([title, text], index) => (
        <div key={title} className={styles.row}>
          <span>
            {index === 0 ? (
              <IconBrandGithub aria-hidden />
            ) : (
              <IconClock aria-hidden />
            )}
          </span>
          <div>
            <h3>{title}</h3>
            <p>{text}</p>
          </div>
        </div>
      ))}
      <p className={styles.note}>
        <b>이번 {exam ? '시험' : '연습'}에서는</b>
        외부 저장소를 만들거나 제출할 필요가 없습니다.{' '}
        {exam
          ? '준비가 완료되면 평가 기준 아래에서 워크스페이스를 열 수 있습니다.'
          : '안내를 읽는 동안 연습용 작업 공간을 준비합니다.'}
      </p>
    </>
  );
}

function Criteria({ info }: { readonly info: GuideInfo }) {
  return (
    <>
      <p className={styles.subtitle}>다음 순서로 평가합니다.</p>
      <ol>
        {info.criteria.map(([title, text], index) => (
          <li key={title} className={styles.row}>
            <span>{index + 1}</span>
            <div>
              <h3>{title}</h3>
              <p>{text}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className={styles.note}>
        <b>기출 전형의 제출 기록</b>
        {info.submission}
      </p>
    </>
  );
}

export function PracticeGuide({
  info,
  entry,
  prepared,
  onDismiss,
}: GuideProps) {
  const { detailHref, examHref, practiceHref, checkingAttempt, resuming } =
    entry ?? {};
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  // 동의와 선택한 모드의 장치 확인을 마치면 과제 소개부터 이어 간다.
  const [step, setStep] = useState(prepared ? 1 : 0);
  const [exam, setExam] = useState(prepared?.exam ?? false);
  const entryHref = exam ? examHref : practiceHref;
  function previous(): void {
    if (prepared && step === 1) onDismiss();
    else setStep(step - 1);
  }
  const settings = step === 0;
  const final = step === STEPS.length - 1;

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  useEffect(() => {
    dialog.current?.scrollTo(0, 0);
    title.current?.parentElement?.scrollTo(0, 0);
    title.current?.focus({ preventScroll: true });
  }, [step]);

  return createPortal(
    <dialog
      ref={dialog}
      className={styles.dialog}
      data-settings={settings}
      aria-labelledby={titleId}
      onCancel={(event) => {
        if (prepared?.starting) event.preventDefault();
        else onDismiss();
      }}
      onClick={(event) => {
        if (settings && event.target === event.currentTarget) onDismiss();
      }}
      onKeyDown={(event) => {
        if (
          settings ||
          prepared?.starting ||
          event.altKey ||
          event.metaKey ||
          event.ctrlKey
        )
          return;
        if (event.key === 'ArrowLeft') previous();
        if (event.key === 'ArrowRight' && !final) setStep(step + 1);
      }}
    >
      <div className={styles.content}>
        <div className={styles.top}>
          {settings ? (
            <strong aria-hidden="true">응시 설정</strong>
          ) : (
            <button
              type="button"
              disabled={prepared?.starting}
              onClick={onDismiss}
            >
              <IconArrowLeft size={18} />
              {prepared ? '응시 준비' : detailHref ? '돌아가기' : '문제 상세'}
            </button>
          )}
          {!settings && (
            <span>
              {exam ? '시험보기' : '연습모드'}
              {info.minutes && ' · ' + info.minutes + '분'}
            </span>
          )}
          {settings && (
            <IconButton label="닫기" onClick={onDismiss}>
              <IconX size={20} />
            </IconButton>
          )}
        </div>
        <section className={styles.body}>
          <h2
            id={titleId}
            tabIndex={-1}
            ref={title}
            className={step < 2 ? 'visually-hidden' : undefined}
          >
            {STEPS[step]}
          </h2>
          {step < 2 && <Employer info={info} />}
          {settings && (
            <>
              <p className={styles.project}>
                {info.series} · {info.stage}
                <b>{info.title}</b>
              </p>
              <fieldset>
                <legend>응시 방식</legend>
                <div className={styles.modes}>
                  <label>
                    <input
                      type="radio"
                      name="mode"
                      checked={exam}
                      disabled={!examHref}
                      onChange={() => setExam(true)}
                    />
                    <span>
                      <b>시험보기</b>
                      <small>
                        {examHref
                          ? '감독 환경에서 실전처럼 응시합니다.'
                          : '현재 감독 시험을 이용할 수 없습니다.'}
                      </small>
                    </span>
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="mode"
                      checked={!exam}
                      onChange={() => setExam(false)}
                    />
                    <span>
                      <b>연습모드</b>
                      <small>감독 없이 같은 과제를 연습합니다.</small>
                    </span>
                  </label>
                </div>
              </fieldset>
              <p role="status" className={styles.help}>
                {exam ? (
                  <IconDeviceDesktop size={18} />
                ) : (
                  <IconClock size={18} />
                )}
                {!practiceHref
                  ? '지금은 응시 환경을 열 수 없어 안내만 확인할 수 있습니다.'
                  : exam
                    ? resuming
                      ? '장치를 연결하고 과제 안내를 확인한 뒤 기존 응시를 이어갑니다.'
                      : '화면과 웹캠을 연결한 뒤 과제 안내를 읽는 동안 작업 공간을 준비합니다.'
                    : resuming
                      ? '진행 중인 작업 공간을 이어서 엽니다.'
                      : '안내를 읽는 동안 작업 공간을 준비합니다. 이때는 풀이 시간이 흐르지 않습니다.'}
              </p>
              {detailHref && (
                <Link
                  href={detailHref}
                  className={styles.detail}
                  onNavigate={onDismiss}
                >
                  문제 상세 및 풀이 기록
                </Link>
              )}
            </>
          )}
          {step === 1 && (
            <div className={styles.intro}>
              <h3>{info.title}</h3>
              <p>{info.overview}</p>
              <p className={styles.subtitle}>
                전체 명세는 작업실의 <b>PROBLEM.md</b>에서 확인할 수 있습니다.
              </p>
            </div>
          )}
          {step === 2 && <Instructions info={info} exam={exam} />}
          {final && <Criteria info={info} />}
          {final &&
            prepared &&
            (prepared.workspace.phase === 'failed' ||
              prepared.workspace.phase === 'paused') && (
              <div role="alert" className={styles.issue}>
                <span>{prepared.workspace.message}</span>
                <Button size="small" onClick={prepared.retry}>
                  {prepared.workspace.phase === 'paused'
                    ? '작업 재개'
                    : '다시 시도'}
                </Button>
              </div>
            )}
          {final && !prepared && (
            <p className={styles.issue}>
              지금은 이 서버에서 워크스페이스를 열 수 없습니다.
            </p>
          )}
          {final && prepared?.error && (
            <p role="alert" className="mt-3 text-red">
              {prepared.error}
            </p>
          )}
        </section>
        <div className={styles.actions}>
          {settings ? (
            <Button onClick={onDismiss}>취소</Button>
          ) : (
            <>
              <button
                type="button"
                disabled={prepared?.starting}
                onClick={previous}
              >
                <IconChevronLeft size={17} />
                이전
              </button>
              <div className={styles.indicators}>
                <nav aria-label="응시 안내 단계">
                  {STEPS.slice(1).map((name, i) => (
                    <button
                      key={name}
                      type="button"
                      disabled={prepared?.starting}
                      aria-label={name}
                      aria-current={step === i + 1 ? 'step' : undefined}
                      onClick={() => setStep(i + 1)}
                    />
                  ))}
                </nav>
                <WorkspaceBar progress={prepared?.workspace} />
              </div>
            </>
          )}
          {settings && entryHref ? (
            checkingAttempt ? (
              <Button disabled>응시 확인 중…</Button>
            ) : (
              <ButtonLink variant="primary" href={entryHref} prefetch={false}>
                {exam ? '장치 연결' : resuming ? '이어서 풀기' : '다음'}{' '}
                <IconArrowRight size={17} />
              </ButtonLink>
            )
          ) : !final ? (
            <Button variant="primary" onClick={() => setStep(step + 1)}>
              다음 <IconArrowRight size={17} />
            </Button>
          ) : (
            <Button
              className={styles.open}
              variant="primary"
              disabled={
                prepared?.workspace.phase !== 'ready' || prepared.starting
              }
              onClick={prepared?.onStart}
            >
              {prepared?.starting ? '여는 중…' : '워크스페이스 열기'}
              <IconArrowRight size={17} aria-hidden />
            </Button>
          )}
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
