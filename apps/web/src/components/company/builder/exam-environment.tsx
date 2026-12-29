import {
  examToolsSchema,
  type Assessment,
  type ExamTools,
} from '@project-c/contracts';
import { Field, Select, TextInput } from '../../ui/fields';
import { Note } from '../../ui/layout';
import { CHAT_LABELS, DEFAULT_TOOLS } from '../assessment/exam-tools';

interface EnvironmentProps {
  readonly assessment: Assessment;
  readonly canProctor: boolean;
  readonly online: boolean;
  readonly onChange: (change: Partial<Assessment>) => void;
}

export function ExamEnvironment({
  assessment,
  canProctor,
  online,
  onChange,
}: EnvironmentProps) {
  const tools = assessment.tools ?? DEFAULT_TOOLS;
  const recording = assessment.isProctored ?? false;
  const unavailable = !online || !canProctor;
  function setTools(change: Partial<ExamTools>) {
    onChange({ tools: { ...tools, ...change } });
  }

  return (
    <>
      <section
        className="grid gap-4 border-t border-line pt-5"
        aria-labelledby="exam-tools"
      >
        <h3 className="title-sub" id="exam-tools">
          AI 도구의 모델
        </h3>
        <Field label="시험 내 AI 대화">
          <Select
            value={tools.assistant}
            onChange={(event) =>
              setTools({
                assistant: examToolsSchema.shape.assistant.parse(
                  event.target.value,
                ),
              })
            }
          >
            {examToolsSchema.shape.assistant.options.map((value) => (
              <option key={value} value={value}>
                {CHAT_LABELS[value]}
              </option>
            ))}
          </Select>
        </Field>
        {(tools.assistant === 'raon-1-mini' ||
          tools.assistant === 'choice') && (
          <p className="text-caption text-muted">
            Raon은 모델이 설정된 로컬 서버에서 사용할 수 있습니다. 질문을 보낼
            때 공개 자료와 최근 대화가 전송됩니다.
          </p>
        )}
        <div className="grid gap-3 md:grid-cols-2">
          {(['claude-code', 'codex'] as const).map((key) => (
            <Field key={key} label={key === 'codex' ? 'Codex' : 'Claude Code'}>
              <TextInput
                type="text"
                maxLength={100}
                value={tools[key] ?? ''}
                placeholder="허용할 모델명 입력"
                onChange={(event) =>
                  setTools({ [key]: event.target.value || null })
                }
              />
            </Field>
          ))}
        </div>
        <p className="text-caption text-muted">
          외부 도구는 비워 두면 사용을 허용하지 않습니다. 입력한 모델명은
          응시자에게 안내되며, 개인 계정의 실제 사용 모델은 시스템이 제어하지
          않습니다.
        </p>
      </section>
      <section
        className="grid gap-3 border-t border-line pt-5"
        aria-labelledby="exam-proctoring"
      >
        <h3 className="title-sub" id="exam-proctoring">
          시험 감독
        </h3>
        <label className="label-field flex items-start gap-2">
          <input
            type="checkbox"
            checked={recording}
            disabled={unavailable && !recording}
            onChange={(event) =>
              onChange({ isProctored: event.target.checked })
            }
          />
          화면·웹캠·마이크와 휴대폰 옆모습 녹화
        </label>
        {unavailable ? (
          <Note>
            {online
              ? '이 서버에서는 시험 감독이 비활성화되어 있습니다.'
              : '팀 모의 평가에서는 녹화하지 않습니다. 기업 평가에서 감독을 설정할 수 있습니다.'}
          </Note>
        ) : (
          <p className="text-cell text-muted">
            응시자가 녹화에 동의한 뒤 신분증, 책상과 주변을 확인하고 전체
            화면에서 시험을 시작합니다.
          </p>
        )}
        <div className="grid gap-1 rounded-panel bg-soft p-4">
          <h4 className="label-field m-0">감독 기록 확인</h4>
          <p className="text-cell">
            {recording
              ? '응시 후 평가 관리에서 지원자별 ‘감독 기록 확인’을 누르면 본인 확인 사진, 책상·배치 사진, 녹화 영상과 확인할 장면이 열립니다. 기록은 점수에 반영하지 않습니다.'
              : '시험 감독을 켠 평가에서만 담당자가 응시 후 사진과 녹화 기록을 확인할 수 있습니다.'}
          </p>
        </div>
      </section>
    </>
  );
}

export function EnvironmentSummary({
  assessment,
}: {
  readonly assessment: Assessment;
}) {
  const tools = assessment.tools ?? DEFAULT_TOOLS;
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 rounded-panel bg-soft p-4 text-cell wrap-anywhere">
      <dt className="text-muted">평가명</dt>
      <dd>{assessment.title}</dd>
      <dt className="text-muted">응시 기간</dt>
      <dd>
        {assessment.deadline}까지 · {assessment.timeLimitMinutes}분
      </dd>
      <dt className="text-muted">시험 감독</dt>
      <dd>
        {assessment.isProctored
          ? '녹화 사용 · 지원자별 감독 기록 확인 가능'
          : '녹화 안 함'}
      </dd>
      <dt className="text-muted">AI 대화</dt>
      <dd>{CHAT_LABELS[tools.assistant]}</dd>
      <dt className="text-muted">Claude Code</dt>
      <dd>{tools['claude-code'] || '사용 안 함'}</dd>
      <dt className="text-muted">Codex</dt>
      <dd>{tools.codex || '사용 안 함'}</dd>
    </dl>
  );
}
