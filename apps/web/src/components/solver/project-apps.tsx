import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  ChartColumn,
  CircleDot,
  CodeXml,
  FileDiff,
  FileText,
  Folder,
  GitBranch,
  Globe,
  Lock,
  RotateCw,
} from 'lucide-react';
import { getSourceLabel } from '@/lib/practice-source';
import { AppIcon } from './desktop-art';
import { DocumentPreview } from './files';
import {
  getAnswerFile,
  getTask,
  STATEMENT,
  createChat,
  type Chat,
  type Problem,
  type WorkFile,
} from './solver';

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

// 시안에 사용한 고객센터 예시 수치. 다른 문제의 자료에는 적용하지 않는다.
const CALLS = [
  [9, 76, 270],
  [10, 114, 500],
  [11, 102, 396],
  [12, 63, 248],
  [13, 81, 340],
  [14, 89, 360],
  [15, 78, 268],
  [16, 72, 201],
  [17, 60, 185],
] as const;
function Dashboard({ onDetails }: { readonly onDetails: () => void }) {
  const peak = CALLS.reduce((prev, row) => (row[2] > prev[2] ? row : prev));
  return (
    <>
      <div className="grid grid-cols-3 py-5 text-[11px] text-(--sub) [&_b]:block [&_b]:text-[clamp(16px,4cqw,30px)] [&_b]:text-(--text)">
        <div>
          최장 평균 대기 시간
          <b>
            {Math.floor(peak[2] / 60)}분 {peak[2] % 60}초
          </b>
        </div>
        <div className="border-l border-(--edge) pl-[3cqw]">
          상담 집중 시간<b>{peak[0]}시</b>
        </div>
        <div className="border-l border-(--edge) pl-[3cqw]">
          전체 상담<b>{CALLS.reduce((n, row) => n + row[1], 0)}건</b>
        </div>
      </div>
      <b className="text-[12px]">시간대별 평균 대기 시간 (분)</b>
      <div className="flex h-[clamp(140px,26cqw,300px)] gap-[2.5%] px-2">
        {CALLS.map(([hour, count, seconds]) => (
          <button
            key={hour}
            className="flex flex-1 flex-col items-center justify-end gap-1 text-[10.5px] text-(--sub)"
            title={hour + '시 · ' + seconds + '초 · ' + count + '건'}
            onClick={onDetails}
          >
            {Number((seconds / 60).toFixed(1))}
            <i
              className={
                'w-[78%] max-w-12 rounded-t-control bg-(--accent) ' +
                (seconds === peak[2] ? '' : 'opacity-40')
              }
              style={{ height: (seconds / peak[2]) * 70 + '%' }}
            />
            {hour}시
          </button>
        ))}
      </div>
    </>
  );
}
export function BrowserWindow({
  problem,
  files,
  editable,
  onOpen,
  workspace,
}: ProjectProps & {
  readonly workspace?: {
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
  const calls = problem.id === '1007';
  const labels = workspace
    ? ['개요', '자료', '미리보기']
    : calls
      ? ['현황', '상담 기록', '개선안']
      : ['개요', '자료', '답안'];
  const answerName = getAnswerFile(problem, editable);
  const html = workspace?.html;
  useEffect(() => {
    if (html) {
      setHistory([0, 2]);
      setIndex(1);
    }
  }, [html]);
  const answer = editable.find((f) => f.name === answerName);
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
            if (page === 2 && workspace?.html)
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
          'min-h-0 flex-1 overflow-auto px-[5cqw] py-3' +
          (workspace ? ' flex flex-col' : '')
        }
      >
        <div className="mb-2 flex items-center gap-1 border-b border-(--edge) pb-2">
          <ChartColumn size={17} className="text-(--accent)" />
          <b className="mr-auto truncate">
            {calls ? '고객센터' : problem.client}
          </b>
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
        {page === 0 &&
          (calls ? (
            <Dashboard onDetails={() => go(1)} />
          ) : (
            <article className={PROSE}>
              {problem.practice && files[0] ? (
                <DocumentPreview file={files[0]} />
              ) : (
                <>
                  <h2>{problem.title}</h2>
                  <p>{problem.request}</p>
                  {workspace ? (
                    <button
                      className={LINK}
                      onClick={() =>
                        workspace.statement
                          ? onOpen(workspace.statement)
                          : go(1)
                      }
                    >
                      {workspace.statement ?? '자료 보기'}{' '}
                      <ArrowUpRight size={14} />
                    </button>
                  ) : (
                    <>
                      <h3>수행 과제</h3>
                      <p>{getTask(problem)}</p>
                    </>
                  )}
                </>
              )}
            </article>
          ))}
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
            {calls ? (
              <table className="mt-2 w-full border-collapse text-right text-[12px] tabular-nums [&_td]:p-2 [&_th]:p-2">
                <thead className="bg-(--pale)">
                  <tr>
                    <th>시간대</th>
                    <th>상담 건수</th>
                    <th>평균 대기</th>
                  </tr>
                </thead>
                <tbody>
                  {CALLS.map(([hour, count, seconds]) => (
                    <tr key={hour} className="border-b border-(--edge)">
                      <td>{hour}시</td>
                      <td>{count}건</td>
                      <td>{seconds}초</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              !workspace &&
              !problem.practice &&
              problem.materials.map((f) => (
                <p key={f.path} className="mt-3">
                  {f.description}
                </p>
              ))
            )}
          </>
        )}
        {page === 2 && workspace && (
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
        {page === 2 && !workspace && (
          <>
            <article className={PROSE}>
              {answer?.text ? (
                <DocumentPreview file={answer} />
              ) : (
                '작성된 답안이 없습니다.'
              )}
            </article>
            {answer && (
              <button
                className={LINK + ' mt-4'}
                onClick={() => onOpen(answer.name)}
              >
                VS Code에서 수정 <ArrowUpRight size={14} />
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export function Repository({
  files,
  editable,
  problem,
  onOpen,
  workspace,
}: ProjectProps & { readonly workspace?: boolean }) {
  const [tab, setTab] = useState(0);
  const changed = editable.filter((file) => file.modified ?? !!file.text);
  const issues = workspace
    ? ['요구사항 확인', '자료 확인']
    : problem.practice?.sourceUrl
      ? problem.practice.sections.map((section) => section.title)
      : problem.id === '1007'
        ? [
            '평균 대기 시간이 가장 긴 시간대 확인',
            '상담 기록이 없을 때 예외 처리',
            '배치 변경 전후 대기 시간 비교',
          ]
        : ['요구사항 확인', '자료 확인', '테스트 확인'];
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
        로컬 프로젝트 미리보기 · GitHub에 전송되지 않습니다.
      </small>
    </div>
  );
}

type AgentWindowProps = {
  readonly agent: 'claude' | 'codex';
  readonly answer?: string;
  readonly problem: Problem;
  readonly onOpen: (name: string) => void;
  readonly onCopy: (chat: Chat) => void;
};
export function AgentWindow({
  agent,
  answer,
  problem,
  onOpen,
  onCopy,
}: AgentWindowProps) {
  const [chat, setChat] = useState(createChat);
  const feedRef = useRef<HTMLDivElement>(null);
  const isCode = agent === 'codex',
    name = isCode ? 'Codex' : 'Claude';
  const ref = isCode
    ? (problem.materials[0]?.path ?? STATEMENT)
    : (answer ?? STATEMENT);
  const options = problem.practice?.sourceUrl
    ? ['문제 자료 확인하기', '요구사항 확인하기']
    : isCode
      ? [
          problem.id === '1007' ? '상담 기록 분석하기' : '문제 자료 확인하기',
          '예외 처리 테스트 작성하기',
        ]
      : ['개선안 검토하기', '담당자 질문 정리하기'];
  function send(value: string) {
    const question = value.trim();
    if (!question) return;
    let reply: string;
    if (problem.practice) {
      reply =
        problem.practice.sourceUrl && /요구사항|조건|제출/.test(question)
          ? getTask(problem)
          : problem.request;
    } else if (isCode) {
      reply = /테스트|예외/.test(question)
        ? '자료가 비어 있거나 값이 같은 경우도 테스트해 보세요.'
        : problem.id === '1007'
          ? '오전 10시의 평균 대기 시간이 500초로 가장 길어요. 이 시간대의 배치를 바꿔 비교해 보세요.'
          : problem.request;
    } else {
      reply = /질문|조건/.test(question)
        ? problem.client + '에게 제약 조건과 우선순위를 확인해 보세요.'
        : '개선안에 효과를 검증할 기준을 추가해 보세요. 같은 자료로 변경 전후를 비교하면 좋아요.';
    }
    setChat({
      ...createChat(),
      agent: name,
      turns: [
        ...chat.turns,
        { question, reply, time: Date.now(), source: null, file: ref },
      ],
    });
    requestAnimationFrame(() => {
      if (feedRef.current)
        feedRef.current.scrollTop = feedRef.current.scrollHeight;
    });
  }
  return (
    <div
      className={
        'flex min-h-0 flex-1 flex-col items-center py-4 ' +
        (isCode ? '' : 'bg-[light-dark(#fcfaf5,#24231f)]')
      }
    >
      <div
        ref={feedRef}
        className="w-[87%] max-w-[600px] flex-1 overflow-auto py-2"
      >
        {!chat.turns.length ? (
          <div className="flex min-h-full flex-col items-center justify-center gap-3 text-center">
            <AppIcon app={agent} size={44} />
            <h2 className="text-[clamp(17px,4cqw,28px)] font-semibold text-inherit">
              {isCode ? '무엇을 만들어 볼까요?' : '어떤 부분부터 살펴볼까요?'}
            </h2>
            <div className="flex flex-wrap justify-center gap-1">
              {options.map((option) => (
                <button
                  key={option}
                  className={TABS + ' border border-(--edge)'}
                  onClick={() => send(option)}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {chat.turns.map((turn, i) => (
              <article key={i} className="my-3 whitespace-pre-wrap">
                <p className="mb-4 ml-auto w-fit max-w-[90%] rounded-[14px] bg-(--hover) px-3 py-2">
                  {turn.question}
                </p>
                <b className="mb-2 flex items-center gap-1.5">
                  <AppIcon app={agent} />
                  {name}
                </b>
                <p>{turn.reply}</p>
                <button
                  className={TABS + ' mt-2 bg-(--hover)'}
                  onClick={() => onOpen(ref)}
                >
                  <FileText size={14} />
                  {ref}
                </button>
              </article>
            ))}
            <button className={LINK} onClick={() => onCopy(chat)}>
              <AppIcon app="orca" size={15} />
              Orca로 대화 복사
            </button>
          </>
        )}
      </div>
      <form
        className="mt-2 w-[87%] max-w-[600px] rounded-[15px] border border-(--edge) bg-(--paper) px-3 py-2.5 shadow-[0_2px_12px_#0001]"
        onSubmit={(e) => {
          e.preventDefault();
          send(chat.draft);
        }}
      >
        <textarea
          className="block w-full resize-none border-0 bg-transparent p-0 font-[inherit] text-inherit outline-none focus:outline-none"
          rows={2}
          value={chat.draft}
          onChange={(e) => setChat({ ...chat, draft: e.target.value })}
          placeholder={name + '에게 요청하기'}
          aria-label={name + ' 메시지'}
          onKeyDown={(e) => {
            if (
              !e.nativeEvent.isComposing &&
              e.key === 'Enter' &&
              !e.shiftKey
            ) {
              e.preventDefault();
              send(chat.draft);
            }
          }}
        />
        <div className="flex items-center gap-1.5 text-[11.5px] text-(--sub)">
          <Folder size={14} />
          프로젝트<small className="ml-auto">모의 대화</small>
          <button
            type="submit"
            aria-label="보내기"
            className={
              'grid size-7 place-items-center rounded-full text-(--paper) ' +
              (isCode ? 'bg-(--text)' : 'bg-[#c96744] text-white')
            }
          >
            <ArrowUp size={17} />
          </button>
        </div>
      </form>
    </div>
  );
}
