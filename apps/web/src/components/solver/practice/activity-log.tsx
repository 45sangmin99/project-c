'use client';

import { useState } from 'react';
import {
  type WorkspaceActivity,
  workspaceActivity,
} from '@project-c/contracts';
import { Button } from '../../ui/button';
import {
  type ActivityEvent,
  changesOf,
  detailsOf,
  isMerged,
  linkActivity,
  sequenceOf,
  titleOf,
} from './activity-detail';
import { api, attemptPath, describe } from './api';

const actors = { USER: '나', AI: 'AI', UNKNOWN: '주체 미상' };
const labels: Record<string, string> = {
  'session.start': '풀이 시작',
  'session.end': '작업 종료',
  'session.restore': '저장본에서 복구',
  'session.create': '새 세션 시작',
  'session.update': '세션 설정 변경',
  'session.remove': '세션 삭제',
  'session.undo': '대화 되돌리기',
  'git.commit': '커밋',
  'git.merge': '브랜치 합치기',
  'git.branch': '브랜치 만들기',
  'git.switch': '브랜치 바꾸기',
  'git.tree': '워크트리 만들기',
  'git.failed': '제출할 커밋 이력 정리 실패',
  'connection.duplicate': '중복 접속',
  'connection.lost': '연결 끊김',
  'connection.restored': '다시 연결',
  'chat.send': 'AI에 질문',
  'chat.answer': 'AI 답변',
  'chat.attempt': 'AI 요청 시도',
  'chat.failure': 'AI 요청 실패',
  'chat.cancel': 'AI 요청 중단',
  'chat.usage': '모델 사용량',
  'model.request': '모델 호출',
  'model.response': '모델 응답',
  'model.retry': '모델 재시도',
  'model.unlinked': '출처를 모르는 모델 호출',
  'agent.start': '하위 에이전트 시작',
  'agent.end': '하위 에이전트 종료',
  'tool.call': '도구 호출',
  'tool.result': '도구 실행 결과',
  'prompt.submit': 'CLI 질문',
  'agent.stop': '에이전트 종료',
  'tool.progress': '도구 실행 상태',
  'tool.decision': '실행 확인',
  'file.read': '파일 열기',
  'web.file.write': '직접 저장',
  'web.file.delete': '직접 삭제',
  'file.write': 'AI 파일 저장',
  'file.create': '파일 생성',
  'file.modify': '파일 수정',
  'file.delete': '파일 삭제',
  'file.excluded': '파일 제외',
  'terminal.command': '명령 실행',
  'terminal.exit': '명령 종료',
  'terminal.error': '실행 오류',
  'test.result': '테스트 결과',
  'staff.send': '담당자에게 질문',
  'staff.message': '담당자 답변',
  'material.open': '문제 자료 열기',
  'edit.start': '편집 시작',
  'edit.end': '편집 종료',
  'edit.discard': '편집 취소',
  'edit.undo': '실행 취소',
  'edit.redo': '다시 실행',
  paste: '붙여넣기',
  preview: '미리보기',
  'staff.open': '담당자 대화 열기',
  'fullscreen.exit': '전체 화면 종료',
  'tab.hidden': '탭 숨김',
  'focus.lost': '창 이탈',
  'focus.returned': '창 복귀',
  'observation.omitted': '기록 제외',
};
const omissions: Record<string, string> = {
  sensitive: '민감정보 제외',
  restricted: '도구별 수집 제한',
  unsupported: '지원하지 않는 항목',
  binary: '바이너리 본문 제외',
  missing: '결과를 확인할 수 없음',
  oversize: '기록 크기 초과',
  changed: '동시 변경',
  unlinked: '앞선 기록 누락',
  interrupted: '중단',
};

interface EventRowProps {
  readonly event: ActivityEvent;
  readonly events: ActivityEvent[];
  readonly links: ReturnType<typeof linkActivity>;
}
function EventRow({ event, events, links }: EventRowProps) {
  const c = event.content;
  const requested = changesOf(event);
  const diff =
    c.diff && typeof c.diff === 'object' && !Array.isArray(c.diff)
      ? c.diff
      : undefined;
  const changes = diff
    ? [
        {
          removed: typeof diff.removed === 'string' ? diff.removed : '',
          added: typeof diff.added === 'string' ? diff.added : '',
        },
      ]
    : requested;
  const agent = event.agentId && links.agents.get(event.agentId);
  const usage =
    c.usage && typeof c.usage === 'object' && !Array.isArray(c.usage)
      ? c.usage
      : undefined;
  const kind =
    event.type === 'web.action' && typeof c.action === 'string'
      ? c.action
      : event.type;
  const title = c.automatic
    ? '파일 자동 불러오기'
    : event.type === 'agent.stop' && typeof c.text === 'string'
      ? 'CLI 최종 답변'
      : (titleOf(event) ?? labels[kind] ?? '기타 기록');
  const text =
    typeof c.text === 'string'
      ? c.text
      : typeof c.error === 'string'
        ? c.error
        : '';
  const rerun = c.rerunOf
    ? events.find((e) => e.type === 'test.result' && e.runId === c.rerunOf)
    : undefined;
  // 편집 기록은 글자를, 커밋은 줄을 센다.
  const unit = event.type.startsWith('git.') ? '줄' : '자';
  const metrics = [
    ...detailsOf(event),
    typeof c.characters === 'number' && c.characters.toLocaleString() + '자',
    typeof c.added === 'number' && c.added.toLocaleString() + unit + ' 추가',
    typeof c.removed === 'number' &&
      c.removed.toLocaleString() + unit + ' 삭제',
    typeof c.slot === 'number' && c.slot + 1 + '번',
    c.retryOf && '이전 요청 재시도',
    typeof c.allow === 'boolean' && (c.allow ? '승인' : '거절'),
    // 막혀서 실행하지 않은 도구에는 실패라고 적지 않는다.
    event.type === 'tool.result' &&
      !c.blocked &&
      (c.outcome === 'success'
        ? '도구 실행 성공'
        : c.outcome === 'error' && '도구 실행 실패'),
    c.reason === 'cancelled'
      ? '요청 취소'
      : c.reason === 'interrupted'
        ? '응답 중단'
        : c.reason === 'timeout'
          ? '시간 초과'
          : undefined,
    typeof c.passed === 'number' && '통과 ' + c.passed,
    typeof c.failed === 'number' && '실패 ' + c.failed,
    typeof c.errors === 'number' && '오류 ' + c.errors,
    typeof c.skipped === 'number' && '건너뜀 ' + c.skipped,
    c.rerunOf &&
      (rerun ? '#' + rerun.sequence + ' 재실행' : '같은 명령 재실행'),
    typeof c.exitCode === 'number' && '종료 코드 ' + c.exitCode,
    typeof c.durationMs === 'number' &&
      (c.durationMs / 1000).toLocaleString() + '초',
    typeof usage?.totalTokens === 'number' &&
      '모델 보고 ' + usage.totalTokens.toLocaleString() + ' 토큰',
    typeof c.status === 'string' && c.status,
    event.parentSequence &&
      event.type !== 'model.response' &&
      '연결 #' + event.parentSequence,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <li className="grid min-w-0 gap-1 border-b border-current/10 py-3 text-sm last:border-b-0">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="tabular-nums">{sequenceOf(event, links)}</span>
        <time dateTime={event.timestamp} className="tabular-nums">
          {new Date(event.timestamp).toLocaleTimeString('ko-KR', {
            hour12: false,
          })}
        </time>
        {event.source !== 'gateway' && <span>{actors[event.actor]}</span>}
        {agent && <span>하위 에이전트 {agent}</span>}
        <strong>{title}</strong>
        {event.generation !== undefined && event.generation > 1 && (
          <span>{event.generation}차 환경</span>
        )}
        {event.omittedReason && (
          <span>미관측 · {omissions[event.omittedReason]}</span>
        )}
      </div>
      {[
        c.path,
        c.command,
        c.test,
        c.command === undefined && !requested.length && c.tool,
      ].map((value, i) =>
        typeof value === 'string' ? (
          <code key={i} className="break-all whitespace-pre-wrap">
            {value}
          </code>
        ) : null,
      )}
      {metrics && <span>{metrics}</span>}
      {(text || changes.length > 0) && (
        <details>
          <summary className="cursor-pointer underline underline-offset-4">
            {changes.length > 0
              ? '변경 내용'
              : event.type === 'tool.call'
                ? '도구 입력 보기'
                : event.type === 'tool.result'
                  ? '실행 결과 보기'
                  : '내용 보기'}
          </summary>
          <div className="mt-2 max-h-52 overflow-auto whitespace-pre-wrap break-all rounded-control bg-(--sand) p-3">
            {text}
            {changes.map(({ removed, added }, i) => (
              <div key={i} className="not-first:mt-3">
                {removed && (
                  <div>
                    삭제 <del>{removed}</del>
                  </div>
                )}
                {added && (
                  <div>
                    추가 <ins>{added}</ins>
                  </div>
                )}
              </div>
            ))}
          </div>
        </details>
      )}
    </li>
  );
}
function intervals(ranges: number[][]): string {
  return ranges
    .map(([a, b]) => (a === b ? '#' + a : '#' + a + '–' + b))
    .join(', ');
}

export function ActivityLog({
  attemptId,
  isTrial,
}: {
  readonly attemptId: string;
  readonly isTrial?: boolean;
}) {
  const [log, setLog] = useState<WorkspaceActivity>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const links = linkActivity(log?.events ?? []);
  async function loadMore() {
    if (loading || log?.next === null) return;
    setLoading(true);
    setError('');
    try {
      const page = await api(
        attemptPath(attemptId, isTrial) + '/activity?after=' + (log?.next ?? 0),
        workspaceActivity,
      );
      setLog((old) =>
        old
          ? { ...old, events: [...old.events, ...page.events], next: page.next }
          : page,
      );
    } catch (e) {
      setError(describe(e));
    } finally {
      setLoading(false);
    }
  }
  return (
    <details
      className="my-5 min-w-0 border-y border-current/15 py-4"
      onToggle={(e) => {
        if (e.currentTarget.open && !log) void loadMore();
      }}
    >
      <summary className="cursor-pointer font-semibold">풀이 과정 기록</summary>
      <p className="my-3 text-sm">
        기록된 순서예요. 관련된 작업은 번호로 연결했고, 모델 호출은 요청과
        응답을 한 줄로 합쳤어요. 미관측은 행동 여부를 확인할 수 없다는 뜻이에요.
      </p>
      {log && (
        <>
          {log.incomplete && (
            <p role="status">일부 기록을 확인하지 못했어요.</p>
          )}
          {log.missing.length > 0 && <p>누락 구간 {intervals(log.missing)}</p>}
          {log.conflicts.length > 0 && (
            <p>내용이 다른 기록이 도착한 구간 {intervals(log.conflicts)}</p>
          )}
          {!log.events.length && <p>이 응시에서 확인된 행동 기록이 없어요.</p>}
          <ol
            className="max-h-[55vh] overflow-y-auto overscroll-contain"
            aria-label="시간순 풀이 기록"
          >
            {log.events.map(
              (event) =>
                !isMerged(event, links) && (
                  <EventRow
                    key={event.sequence}
                    event={event}
                    events={log.events}
                    links={links}
                  />
                ),
            )}
          </ol>
          {log.next === null && (
            <details className="mt-4 text-sm">
              <summary className="cursor-pointer font-semibold">
                제출 파일 {log.files.length}개와 SHA-256
              </summary>
              {log.fallbackAt && (
                <p>
                  마지막 저장본을 사용했어요.{' '}
                  {new Date(log.fallbackAt).toLocaleString('ko-KR')}
                </p>
              )}
              <ul>
                {log.files.map((file) => (
                  <li className="my-2 grid gap-1 break-all" key={file.path}>
                    {file.path}
                    <code>{file.sha256}</code>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
      {loading ? (
        <p role="status">기록을 불러오고 있어요.</p>
      ) : error ? (
        <div role="alert">
          {error} <Button onClick={() => void loadMore()}>다시 시도</Button>
        </div>
      ) : (
        log?.next && (
          <Button onClick={() => void loadMore()}>다음 기록 보기</Button>
        )
      )}
    </details>
  );
}
