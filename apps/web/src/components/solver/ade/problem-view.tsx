import type { WorkspaceStaff } from '@project-c/contracts';
import {
  IconListTree,
  IconMaximize,
  IconPackageExport,
} from '@tabler/icons-react';
import { useRef } from 'react';
import { statementPath } from '../practice/workspace-files';
import { useTreeFiles, useWork } from './ade-context';
import { IconButton, TextButton } from './buttons';
import { DeliverableRows, deliverableStates } from './deliverable-rows';
import { FileIcon } from './file-icon';
import { fileKey } from './file-key';
import { joinClasses } from './join-classes';
import { problemTab } from './layout';
import { MarkdownText } from './markdown';
import { MenuButton } from './menu-button';
import { StaffAvatar } from './staff-avatar';

interface ProblemViewProps {
  /** 가운데 칸에 크게 보일 때 */
  readonly isWide?: boolean;
}

export function ProblemView({ isWide = false }: ProblemViewProps) {
  const { problem, dispatch, attempt, deliverables, submitTree, openFile } =
    useWork();
  const staff = attempt.pinnedProblem?.staff ?? [];
  const ready = deliverables.filter(({ status }) => status === 'ready').length;
  const { list, open } = useTreeFiles();
  const area = useRef<HTMLDivElement>(null);
  const sections = problem.sections ?? [];
  const statement = statementPath(list);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {(sections.length > 1 || deliverables.length > 0 || !isWide) && (
        <div className="flex h-10 shrink-0 items-center gap-1 border-b border-(--ade-line) px-2.5">
          {sections.length > 1 && (
            <MenuButton
              name="목차"
              className="inline-flex h-7.5 items-center gap-1.5 rounded-[8px] px-2 text-(length:--ade-m) text-(--ade-muted) hover:bg-(--ade-hover) aria-expanded:bg-(--ade-hover)"
              entries={sections.map((section, index) => ({
                label: section.title,
                onSelect: () =>
                  area.current
                    ?.querySelectorAll('section')
                    [index]?.scrollIntoView({ block: 'start' }),
              }))}
            >
              <IconListTree size={15} aria-hidden />
              목차
            </MenuButton>
          )}
          {deliverables.length > 0 && (
            <MenuButton
              name="제출물"
              className="inline-flex h-7.5 items-center gap-1.5 rounded-[8px] px-2 text-(length:--ade-m) text-(--ade-muted) hover:bg-(--ade-hover) aria-expanded:bg-(--ade-hover)"
              entries={deliverables.map(({ label, path, file, status }) => ({
                label,
                note: path,
                icon: <FileIcon path={file ?? path} />,
                end: deliverableStates[status],
                blockedBy: file && submitTree !== undefined ? undefined : path,
                onSelect: () =>
                  file &&
                  submitTree !== undefined &&
                  openFile(fileKey(submitTree, file)),
              }))}
            >
              <IconPackageExport size={15} aria-hidden />
              제출물
              <span className="tabular-nums">
                {ready}/{deliverables.length}
              </span>
            </MenuButton>
          )}
          <span className="flex-1" />
          {!isWide && (
            <IconButton
              name="크게 보기"
              onClick={() => dispatch({ type: 'open', tab: problemTab })}
              className="max-lg:hidden"
            >
              <IconMaximize size={16} />
            </IconButton>
          )}
        </div>
      )}
      <div
        ref={area}
        tabIndex={0}
        aria-label="문제"
        className="min-h-0 flex-1 overflow-y-auto focus-visible:outline-offset-[-3px]"
      >
        <article
          className={joinClasses(
            'px-5 pt-5 pb-8',
            isWide && 'mx-auto max-w-190 px-8',
          )}
        >
          <h2 className="text-(length:--ade-title) font-bold text-(--ade-ink)">
            {problem.title}
          </h2>
          <p className="mt-0.5 text-(length:--ade-m) text-(--ade-muted)">
            {problem.client}
          </p>
          {problem.request && (
            <div className="mt-4">
              <MarkdownText text={problem.request} />
            </div>
          )}
          {sections.map((section, index) => (
            <section key={index} className="mt-6 scroll-mt-3">
              <h3 className="mb-1.5 font-semibold text-(--ade-ink)">
                {section.title}
              </h3>
              {section.intro && <MarkdownText text={section.intro} />}
              {section.items.length === 1 ? (
                <MarkdownText text={section.items[0]} />
              ) : (
                <ul className="grid list-disc gap-1.5 pl-4.5 marker:text-(--ade-muted)">
                  {section.items.map((item, at) => (
                    <li key={at}>
                      <MarkdownText text={item} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
          {staff.length > 0 && (
            <section className="mt-6">
              <h3 className="mb-1.5 font-semibold text-(--ade-ink)">
                물어볼 사람
              </h3>
              <StaffRows staff={staff} />
            </section>
          )}
          {deliverables.length > 0 && (
            <section className="mt-6">
              <h3 className="mb-0.5 font-semibold text-(--ade-ink)">
                제출할 것
              </h3>
              <p className="mb-1 text-(length:--ade-m) text-(--ade-muted)">
                main 브랜치의 파일을 제출합니다.
              </p>
              <div className="-mx-2">
                <DeliverableRows canOpen />
              </div>
            </section>
          )}
          {statement && (
            <TextButton
              look="line"
              className="mt-6"
              onClick={() => open(statement)}
            >
              <FileIcon path={statement} />
              {statement}
            </TextButton>
          )}
        </article>
      </div>
    </div>
  );
}

function StaffRows({ staff }: { readonly staff: readonly WorkspaceStaff[] }) {
  const { openChat } = useWork();
  return (
    <ul className="-mx-2 grid gap-0.5">
      {staff.map((person) => (
        <li key={person.id}>
          <button
            type="button"
            onClick={() => openChat(person.id)}
            className="flex min-h-9 w-full items-center gap-2 rounded-[8px] px-2 text-left hover:bg-(--ade-hover)"
          >
            <StaffAvatar id={person.id} size="small" />
            <span className="min-w-0 flex-1">
              {person.name}{' '}
              <span className="text-(length:--ade-m) text-(--ade-muted)">
                {[person.team, person.role].filter(Boolean).join(', ')}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
