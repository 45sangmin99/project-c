'use client';

import { useState } from 'react';
import { AgentTerminal } from '@/components/attempt/agent-terminal';
import {
  AttemptStatus,
  type AttemptState,
} from '@/components/attempt/attempt-status';
import { ClientChat, type ChatMessage } from '@/components/attempt/client-chat';
import { CodeView } from '@/components/attempt/code-view';
import { ConsentPanel } from '@/components/attempt/consent-panel';
import { PostQuestions } from '@/components/attempt/post-questions';
import { PrepSteps } from '@/components/attempt/prep-steps';
import { ProblemDetail } from '@/components/attempt/problem-detail';
import { StudioBrief } from '@/components/attempt/studio-brief';
import { StudioEditor } from '@/components/attempt/studio-editor';
import { StudioLayout } from '@/components/attempt/studio-layout';
import { StudioToolbar } from '@/components/attempt/studio-toolbar';
import { SubmitDialog } from '@/components/attempt/submit-dialog';
import { TimeLeft } from '@/components/attempt/time-left';
import { ToolPicker, type AgentTool } from '@/components/attempt/tool-picker';
import { Button } from '@/components/ui/button';
import { Demo, Group, type DemoGroupProps } from './demo';
import styles from './gallery.module.css';
import { chatMessages, code, problem, questions, TITLE } from './samples';

const STATES: readonly AttemptState[] = [
  'not-started',
  'preparing',
  'in-progress',
  'paused',
  'submitted',
  'answering',
  'grading',
  'completed',
  'grading-failed',
];

const PATHS = ['src/queue.ts', 'src/queue.test.ts', 'README.md'];

const REPLY_DELAY_MS = 800;

export function AttemptDemos({ notify }: DemoGroupProps) {
  const [tool, setTool] = useState<AgentTool>('claude-code');
  const [isBookmarked, setIsBookmarked] = useState(false);
  const [answers, setAnswers] = useState<readonly string[]>(() =>
    questions.map(() => ''),
  );
  return (
    <>
      <Group title="응시 준비">
        <Demo name="ProblemDetail" className={styles.narrow}>
          <ProblemDetail
            problem={problem}
            startHref="#studio"
            isBookmarked={isBookmarked}
            onBookmark={setIsBookmarked}
          />
        </Demo>
        <Demo name="ConsentPanel">
          <ConsentPanel
            action={(formData) =>
              notify(
                formData.has('improvement')
                  ? '두 항목에 모두 동의했어요.'
                  : '응시 기록에 동의했어요.',
              )
            }
            onCancel={() => notify('동의를 취소했어요.')}
          />
        </Demo>
        <Demo name="ToolPicker" className={styles.narrow}>
          <ToolPicker value={tool} onChange={setTool} />
        </Demo>
        <Demo name="PrepSteps" className={styles.narrow}>
          <PrepSteps
            steps={[
              { title: '기록 안내 동의', state: 'done' },
              {
                title: '작업 공간을 준비하지 못했어요',
                state: 'failed',
                description: '제한 시간은 아직 시작되지 않았습니다.',
                action: <Button size="small">다시 시도</Button>,
              },
              {
                title: 'Claude Code 로그인',
                state: 'current',
                description: '로그인하는 동안에는 제한 시간이 흐르지 않습니다.',
                action: (
                  <Button size="small" variant="primary">
                    로그인하기
                  </Button>
                ),
              },
              { title: '응시 시작', state: 'waiting' },
            ]}
          />
        </Demo>
        <Demo name="AttemptStatus" className={styles.row}>
          {STATES.map((state) => (
            <AttemptStatus key={state} state={state} />
          ))}
        </Demo>
      </Group>
      <Group title="응시 화면">
        <Demo name="TimeLeft" className={styles.row}>
          <TimeLeft seconds={4360} />
          <TimeLeft seconds={598} />
        </Demo>
        <div id="studio">
          <Demo
            name="StudioLayout, StudioToolbar, StudioBrief, StudioEditor, AgentTerminal, ClientChat, SubmitDialog"
            className={styles.studio}
          >
            <StudioDemo notify={notify} />
          </Demo>
        </div>
        <Demo name="AgentTerminal (로그인 전)" className={styles.dark}>
          <AgentTerminal
            agentName="Claude Code"
            isSignedIn={false}
            onSignIn={() => notify('로그인 화면을 엽니다.')}
            agent={null}
            terminal="~/project $"
            preview="앱을 실행하면 여기에 보입니다."
          />
        </Demo>
        <Demo name="PostQuestions">
          <PostQuestions
            questions={questions}
            answers={answers}
            onChange={setAnswers}
            onSubmit={() =>
              notify(
                `${answers.filter((answer) => answer.trim() !== '').length}개의 답을 제출했어요.`,
              )
            }
          />
        </Demo>
      </Group>
    </>
  );
}

function StudioDemo({ notify }: DemoGroupProps) {
  const [messages, setMessages] =
    useState<readonly ChatMessage[]>(chatMessages);
  const [isReplying, setIsReplying] = useState(false);
  const [currentPath, setCurrentPath] = useState('src/queue.ts');
  const [isSubmitting, setIsSubmitting] = useState(false);

  function reply(question: string): void {
    setMessages((current) => [
      ...current,
      { id: crypto.randomUUID(), author: 'candidate', text: question },
    ]);
    setIsReplying(true);
    setTimeout(() => {
      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          author: 'client',
          text: '그건 확인해 봐야 해요.',
        },
      ]);
      setIsReplying(false);
    }, REPLY_DELAY_MS);
  }

  return (
    <>
      <StudioLayout
        toolbar={
          <StudioToolbar
            title={TITLE}
            difficulty="보통"
            job="개발"
            mode="practice"
            secondsLeft={4360}
            onLeave={() => notify('저장했어요.')}
            onSubmit={() => setIsSubmitting(true)}
          />
        }
        brief={
          <StudioBrief
            client={problem.client}
            request={problem.request}
            materials={['data/calls.csv']}
            deliverables={problem.deliverables}
          />
        }
        editor={
          <StudioEditor
            paths={PATHS}
            currentPath={currentPath}
            isSaved
            onSelect={setCurrentPath}
            onCreate={() => notify('새 파일을 만듭니다.')}
            onExpand={() => notify('편집기를 넓힙니다.')}
            onRun={() => notify('앱을 실행합니다.')}
            panel={
              <AgentTerminal
                agentName="Claude Code"
                isSignedIn
                onSignIn={() => notify('로그인 화면을 엽니다.')}
                agent={
                  '› 상담 기록을 읽어서 시간대별 대기 시간을 계산해 줘\n파일 읽기  data/calls.csv\n파일 수정  src/queue.ts'
                }
                terminal={'~/project $ npm test\n테스트 2개 통과'}
                preview="앱을 실행하면 여기에 보입니다."
              />
            }
          >
            <CodeView
              label={currentPath}
              code={currentPath === 'src/queue.ts' ? code : `// ${currentPath}`}
            />
          </StudioEditor>
        }
        chat={
          <ClientChat
            client="운영팀장"
            messages={messages}
            connection="ready"
            isReplying={isReplying}
            onSend={reply}
          />
        }
      />
      <SubmitDialog
        isOpen={isSubmitting}
        files={[
          { path: 'src/queue.ts', modified: '2분 전 수정' },
          { path: 'src/queue.test.ts', modified: '5분 전 수정' },
        ]}
        missing={['관련 문서']}
        onClose={() => setIsSubmitting(false)}
        onSubmit={() => {
          setIsSubmitting(false);
          notify('제출했어요.');
        }}
      />
    </>
  );
}
