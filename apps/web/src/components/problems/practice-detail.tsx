'use client';

import {
  IconArrowRight,
  IconBrandGithub,
  IconClock,
  IconDownload,
  IconExternalLink,
  IconFileText,
  IconListCheck,
} from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import type { PracticeManifest } from '@/lib/practice-catalog';
import type { AttemptState } from '../attempt/attempt-status';
import { sessionKey } from '../solver/sandbox';
import { getPracticeState } from '../solver/practice-record';
import { ButtonLink } from '../ui/button';
import { Icon } from '../ui/icon';
import { BackLink, MetaLine } from '../ui/layout';

export interface PracticeDetailProps {
  readonly id: string;
  readonly practice: PracticeManifest;
}

export function PracticeDetail({ id, practice }: PracticeDetailProps) {
  const [language, setLanguage] = useState(practice.languages?.[0]);
  const [state, setState] = useState<AttemptState | null>(null);
  const [remote, setRemote] = useState(false);
  useEffect(() => {
    const connected = Boolean(sessionKey());
    setRemote(connected);
    setState(connected ? 'not-started' : getPracticeState(id));
  }, [id]);
  const href = '/problems/' + id;
  const archiveUrl = practice.sourceUrl?.replace(
    /\/blob\/([a-f0-9]{40})\/.+$/,
    '/archive/$1.zip',
  );
  const canResume = state === 'paused' || state === 'in-progress';
  const submitted = state === 'submitted';
  const completed = state === 'completed';
  const selected = canResume || submitted ? undefined : language;
  const solveHref = selected
    ? href + '/solve?language=' + encodeURIComponent(selected.name)
    : href + '/solve';
  return (
    <main className="sphinx-page container pt-9 pb-16 max-md:pt-6">
      <BackLink href="/problems">문제 목록</BackLink>
      <div className="mt-7 grid grid-cols-[minmax(0,1fr)_340px] items-start gap-x-18 gap-y-8 max-lg:grid-cols-1">
        <header>
          <p className="label-field text-blue-hover">{practice.client}</p>
          <h1 className="sphinx-title mt-2 mb-4">{practice.title}</h1>
          <MetaLine>
            <span>{practice.job}</span>
            <span>{practice.difficulty}</span>
            <span>
              {practice.sourceUrl ? '기업 공개 과제' : 'Sphinx 자체 실습'}
            </span>
          </MetaLine>
          <p className="mt-7 rounded-panel bg-(--sand) p-7 max-md:p-5 text-[1.32rem] leading-[1.55] font-semibold tracking-[-0.03em] text-ink">
            {practice.request}
          </p>
        </header>
        <aside className="rounded-panel border border-divider bg-(--paper) p-6 lg:sticky lg:top-6 lg:col-start-2 lg:row-span-2">
          <h2 className="label-head flex items-center gap-2">
            <Icon icon={IconClock} size={17} />
            연습 시간
          </h2>
          <p className="my-1 text-[2.25rem] font-bold tracking-[-0.04em] text-ink">
            <span className="home-highlight">
              {practice.timeLimitMinutes}분
            </span>
          </p>
          <p className="text-cell mb-5">{practice.timeNote}</p>
          {selected && (
            <label className="label-field mb-4 grid gap-2">
              구현 언어
              <select
                className="h-control rounded-control border border-control-border bg-surface px-3 font-sans text-body"
                disabled={state === null}
                value={selected.name}
                onChange={(event) =>
                  setLanguage(
                    practice.languages?.find(
                      (option) => option.name === event.target.value,
                    ),
                  )
                }
              >
                {practice.languages?.map((option) => (
                  <option key={option.name}>{option.name}</option>
                ))}
              </select>
            </label>
          )}
          <div className="grid gap-2">
            <ButtonLink
              href={submitted ? href + '/questions' : solveHref}
              prefetch={false}
              variant="primary"
              size="large"
            >
              {remote
                ? '개인 작업 공간에서 시작'
                : submitted
                  ? '제출 후 질문에 답하기'
                  : canResume
                    ? '이어 풀기'
                    : completed
                      ? '다시 풀기'
                      : '풀이 시작하기'}
              <Icon icon={IconArrowRight} size={17} />
            </ButtonLink>
            {(completed || submitted) && (
              <ButtonLink href={href + '/result'}>내 제출 기록</ButtonLink>
            )}
            {practice.sourceUrl && (
              <ButtonLink
                href={practice.sourceUrl}
                target="_blank"
                rel="noreferrer"
              >
                <Icon icon={IconBrandGithub} size={18} />
                GitHub 원문 보기
                <Icon icon={IconExternalLink} size={15} />
              </ButtonLink>
            )}
            {archiveUrl && archiveUrl !== practice.sourceUrl && (
              <a
                href={archiveUrl}
                target="_blank"
                rel="noreferrer"
                className="text-cell mt-1 flex justify-center items-center gap-1.5 text-blue-hover hover:underline"
              >
                <Icon icon={IconDownload} size={15} />
                원본 저장소 ZIP 받기
              </a>
            )}
          </div>
          <p className="text-chat mt-5 border-t border-line pt-4">
            가상 데스크톱에서 파일을 작성하고 제출합니다. 풀이와 제출 기록은 이
            브라우저에 저장됩니다.
          </p>
          <p className="text-caption mt-2 text-muted">
            AI 대화는 모의 기능입니다. 코드 실행과 자동 채점은 지원하지
            않습니다.
          </p>
        </aside>
        <article className="grid min-w-0 gap-8 lg:col-start-1">
          {practice.sections.map((section) => (
            <section key={section.title}>
              <h2 className="title-section mb-3">{section.title}</h2>
              <ul className="text-reading grid list-disc gap-2.5 pl-5 leading-[1.75] marker:text-dim">
                {section.items.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </section>
          ))}
          <section className="border-t border-line pt-7">
            <h2 className="title-section mb-3 flex items-center gap-2">
              <Icon icon={IconFileText} />
              시작 파일
            </h2>
            <p className="text-chat mb-3">
              빈 파일을 미리 만들어 둡니다. 필요한 파일은 경로를 입력해 추가할
              수 있습니다.
            </p>
            <ul className="text-cell grid gap-2 rounded-panel bg-soft p-4 font-mono">
              {[...(selected?.files ?? []), ...practice.starters].map(
                (name) => (
                  <li key={name}>{name}</li>
                ),
              )}
            </ul>
          </section>
          <section>
            <h2 className="title-section mb-3 flex items-center gap-2">
              <Icon icon={IconListCheck} />
              제출 전 확인
            </h2>
            <ul className="text-reading grid gap-2.5">
              {practice.criteria.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>
        </article>
      </div>
    </main>
  );
}
