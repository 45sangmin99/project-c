import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  ChartColumn,
  CircleDot,
  CodeXml,
  FileDiff,
  FileText,
  GitBranch,
  Globe,
  Lock,
  RotateCw,
} from 'lucide-react';
import { getSourceLabel } from '@/lib/practice-source';
import { AppIcon } from './desktop-art';
import { getTask, STATEMENT, type Problem, type WorkFile } from './solver';

interface ProjectProps {
  readonly editable: WorkFile[];
  readonly problem: Pick<
    Problem,
    'id' | 'title' | 'request' | 'client' | 'practice'
  > & {
    readonly materials: readonly Pick<
      Problem['materials'][number],
      'path' | 'description'
    >[];
  };
  readonly files: WorkFile[];
  readonly onOpen: (name: string) => void;
}
const LINK = 'inline-flex items-center gap-1 text-[12px] text-(--accent)';
const TABS =
  'flex items-center justify-center gap-2 rounded-panel px-2 py-1.5 text-[12px] hover:bg-(--hover)';
const PROSE =
  'leading-[1.8] whitespace-pre-wrap [&_h2]:text-[17px] [&_h2]:text-inherit [&_h3]:mt-4 [&_h3]:text-[14px] [&_h3]:text-inherit';

export function BrowserWindow({
  problem,
  files,
  onOpen,
  workspace,
}: ProjectProps & {
  readonly workspace: {
    readonly statement?: string;
    readonly html?: { readonly path: string } | null;
    readonly preview?: ReactNode;
    readonly onPreview: (path: string) => void;
  };
}) {
  const [history, setHistory] = useState([0]);
  const [index, setIndex] = useState(0);
  const page = history[index];
  const contentRef = useRef<HTMLDivElement>(null);
  const labels = ['개요', '자료', '미리보기'];
  const html = workspace.html;
  useEffect(() => {
    if (html) {
      setHistory([0, 2]);
      setIndex(1);
    }
  }, [html]);
  function go(next: number) {
    if (next !== page) {
      setHistory([...history.slice(0, index + 1), next]);
      setIndex(index + 1);
    }
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-3 border-b border-(--edge) bg-(--pale) px-3 text-(--sub)">
        <button
          title="뒤로"
          disabled={!index}
          onClick={() => setIndex(index - 1)}
        >
          <ArrowLeft size={15} />
        </button>
        <button
          title="앞으로"
          disabled={index === history.length - 1}
          onClick={() => setIndex(index + 1)}
        >
          <ArrowRight size={15} />
        </button>
        <button
          title="새로 고침"
          onClick={() => {
            if (page === 2 && workspace.html)
              workspace.onPreview(workspace.html.path);
            else contentRef.current?.scrollTo(0, 0);
          }}
        >
          <RotateCw size={14} />
        </button>
        <span className="flex h-6 min-w-0 flex-1 items-center justify-center gap-1 rounded-panel bg-(--paper) px-2 font-mono text-[11px]">
          <Lock size={12} />
          <span className="truncate">
            project.local /{' '}
            {page === 2 && html
              ? html.path
              : ['dashboard', 'data', 'solution'][page]}
          </span>
        </span>
        <button title="프로젝트 홈" onClick={() => go(0)}>
          <Globe size={15} />
        </button>
      </div>
      <div
        key={page}
        ref={contentRef}
        className={
          'min-h-0 flex-1 overflow-auto px-[5cqw] py-3' + ' flex flex-col'
        }
      >
        <div className="mb-2 flex items-center gap-1 border-b border-(--edge) pb-2">
          <ChartColumn size={17} className="text-(--accent)" />
          <b className="mr-auto truncate">{problem.client}</b>
          {labels.map((text, i) => (
            <button
              key={text}
              className={
                TABS +
                ' shrink-0 aria-pressed:bg-(--tint) aria-pressed:text-(--accent)'
              }
              aria-pressed={page === i}
              onClick={() => go(i)}
            >
              {text}
            </button>
          ))}
        </div>
        {page === 0 && (
          <article className={PROSE}>
            <h2>{problem.title}</h2>
            <p>{problem.request}</p>
            <button
              className={LINK}
              onClick={() =>
                workspace.statement ? onOpen(workspace.statement) : go(1)
              }
            >
              {workspace.statement ?? '자료 보기'} <ArrowUpRight size={14} />
            </button>
          </article>
        )}
        {page === 1 && (
          <>
            {problem.practice && (
              <div className="mb-3 flex flex-wrap gap-4">
                <button className={LINK} onClick={() => onOpen(STATEMENT)}>
                  {STATEMENT}
                  <ArrowUpRight size={14} />
                </button>
                {problem.practice.sourceUrl && (
                  <a
                    className={LINK}
                    target="_blank"
                    rel="noreferrer"
                    href={problem.practice.sourceUrl}
                  >
                    {getSourceLabel(problem.practice.sourceUrl)}
                    <ArrowUpRight size={14} />
                  </a>
                )}
              </div>
            )}
            {problem.materials.map((f) => (
              <button
                key={f.path}
                className={LINK + ' mr-4 mb-2'}
                onClick={() => onOpen(f.path)}
              >
                {f.path}
                <ArrowUpRight size={14} />
              </button>
            ))}
          </>
        )}
        {page === 2 && (
          <>
            <div className="flex flex-wrap gap-3 pb-2">
              {files
                .filter((f) => /\.html?$/i.test(f.name) && !f.modified)
                .map(({ name }) => (
                  <button
                    key={name}
                    className={LINK}
                    onClick={() => workspace.onPreview(name)}
                  >
                    <FileText size={14} />
                    {name}
                  </button>
                ))}
            </div>
            {workspace.preview}
          </>
        )}
      </div>
    </div>
  );
}

export function Repository({ files, editable, problem, onOpen }: ProjectProps) {
  const [tab, setTab] = useState(0);
  const changed = editable.filter((file) => file.modified ?? !!file.text);
  const issues = ['요구사항 확인', '자료 확인'];
  const captions = problem.practice?.sourceUrl
    ? problem.practice.sections.map((section) =>
        [section.intro, ...section.items].filter(Boolean).join('\n'),
      )
    : [
        problem.request,
        problem.materials.map((f) => f.path).join(', '),
        getTask(problem),
      ];
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 bg-(--pale) px-4 pt-3 pb-2">
        <AppIcon app="github" size={23} />
        workspace /{' '}
        <b className="truncate">
          {problem.id === '1007' ? 'call-center' : 'project-' + problem.id}
        </b>
        {problem.practice?.sourceUrl && (
          <a
            href={problem.practice.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className={LINK + ' ml-auto shrink-0'}
          >
            {getSourceLabel(problem.practice.sourceUrl)}{' '}
            <ArrowUpRight size={14} />
          </a>
        )}
      </div>
      <div className="flex gap-1 border-b border-(--edge) bg-(--pale) px-3">
        {[
          'Code',
          problem.practice?.sourceUrl ? '문제 설명' : 'Issues',
          '변경 사항',
        ].map((name, i) => {
          const Glyph = [CodeXml, CircleDot, FileDiff][i];
          return (
            <button
              key={name}
              className={
                TABS +
                ' border-b-2 border-transparent aria-pressed:border-[#ef8c6c]'
              }
              aria-pressed={i === tab}
              onClick={() => setTab(i)}
            >
              <Glyph size={14} />
              {name}
            </button>
          );
        })}
      </div>
      <div className="flex-1 overflow-auto px-4 py-2 text-[12px]">
        {tab === 0 && (
          <>
            <div className="flex items-center gap-1.5 rounded-panel bg-(--pale) p-2">
              <GitBranch size={14} />
              main{' '}
              <span className="ml-auto">프로젝트 파일 {files.length}개</span>
            </div>
            {files.map((file) => (
              <button
                key={file.name}
                className="flex w-full items-center gap-2 border-b border-(--edge) p-2 hover:bg-(--hover)"
                onClick={() => onOpen(file.name)}
              >
                <FileText size={15} />
                <span className="truncate">{file.name}</span>
                <span className="ml-auto shrink-0 text-[11px] text-(--sub)">
                  {changed.includes(file)
                    ? '수정됨'
                    : editable.includes(file)
                      ? '작업 파일'
                      : '읽기 전용'}
                </span>
              </button>
            ))}
          </>
        )}
        {tab === 1 &&
          issues.map((name, i) => (
            <details key={name} className="border-b border-(--edge) py-2">
              <summary className="cursor-pointer">{name}</summary>
              <p className="mt-2 pl-3 whitespace-pre-line text-(--sub)">
                {captions[i]}
              </p>
            </details>
          ))}
        {tab === 2 &&
          (changed.length ? (
            changed.map((file) => (
              <details open key={file.name} className="mb-3">
                <summary className="cursor-pointer font-medium">
                  {file.name}
                </summary>
                <pre className="mt-2 whitespace-pre-wrap">{file.text}</pre>
              </details>
            ))
          ) : (
            <p className="p-5 text-center">변경된 파일이 없습니다.</p>
          ))}
      </div>
      <small className="border-t border-(--edge) p-2 text-center text-[11px] text-(--sub)">
        응시 환경 프로젝트 미리보기 · GitHub에 전송되지 않습니다.
      </small>
    </div>
  );
}
