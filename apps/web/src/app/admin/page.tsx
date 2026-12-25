'use client';
import { useState } from 'react';
import {
  ArrowRight,
  Check,
  Clock3,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { GOALS, LEVELS, PROBLEMS, type Problem } from '@/catalog';
import {
  buildCriteria,
  EXAMPLE,
  getInterview,
  isValidRubric,
  recommendExam,
  savedExamsSchema,
  type Criterion,
  type Exam,
} from '@/assessment';
import { toggleSelection, useLearner, useLocalState } from '@/session';

const STEPS = ['인재상 설정', '평가 기준표', '문제 추천', '면접 질문'];
type EditorProps = { exam: Exam; update: (change: Partial<Exam>) => void };
function JobForm({ exam, update }: EditorProps) {
  return (
    <>
      <h2>어떤 동료를 찾고 있나요?</h2>
      <div className="form-pair">
        <label>
          채용 직무
          <input
            value={exam.role}
            maxLength={60}
            onChange={(event) => update({ role: event.target.value })}
          />
        </label>
        <label>
          경력 수준
          <select
            value={exam.experience}
            onChange={(event) => update({ experience: event.target.value })}
          >
            <option>신입</option>
            <option>주니어</option>
            <option>시니어</option>
          </select>
        </label>
      </div>
      <label className="field">
        기대하는 행동과 역량
        <textarea
          rows={5}
          value={exam.expectation}
          maxLength={1200}
          onChange={(event) => update({ expectation: event.target.value })}
        />
      </label>
    </>
  );
}
function RubricEditor({ exam, update }: EditorProps) {
  const [preview, setPreview] = useState(false);
  const baseline = buildCriteria(exam);
  const sum = exam.criteria.reduce((total, row) => total + row.points, 0);
  function editRow(index: number, change: Partial<Criterion>) {
    update({
      criteria: exam.criteria.map((row, i) =>
        index === i ? { ...row, ...change } : row,
      ),
    });
  }
  function simulate(rows: Criterion[]) {
    return rows.reduce(
      (score, row, i) => score + row.points * (i === 0 ? 1 : i === 1 ? 0.5 : 0),
      0,
    );
  }
  return (
    <>
      <div className="between">
        <h2>평가 기준표</h2>
        <b className={sum === 100 ? 'blue' : 'warning'}>{sum} / 100점</b>
      </div>
      <p>기본 수준은 항목 배점의 50%, 우수 수준은 100%를 부여합니다.</p>
      {exam.criteria.map((row, i) => (
        <div className="criterion stack" key={i}>
          <div className="criterion-top">
            <select
              aria-label={i + 1 + '번 평가 역량'}
              value={row.goal}
              onChange={(event) => {
                const goal = GOALS.find((name) => name === event.target.value);
                if (goal) {
                  editRow(i, { goal });
                }
              }}
            >
              {GOALS.map((goal) => (
                <option key={goal}>{goal}</option>
              ))}
            </select>
            <input
              aria-label={i + 1 + '번 평가 항목'}
              placeholder="평가 항목"
              value={row.name}
              onChange={(event) => editRow(i, { name: event.target.value })}
            />
            <input
              aria-label={i + 1 + '번 배점'}
              type="number"
              min={1}
              max={100}
              value={row.points || ''}
              onChange={(event) =>
                editRow(i, { points: Number(event.target.value) })
              }
            />
            <button
              className="icon"
              aria-label={i + 1 + '번 항목 삭제'}
              disabled={exam.criteria.length === 1}
              onClick={() =>
                update({
                  criteria: exam.criteria.filter((_, index) => index !== i),
                })
              }
            >
              <Trash2 size={17} />
            </button>
          </div>
          <div className="form-pair">
            <label>
              기본
              <textarea
                rows={2}
                value={row.basic}
                onChange={(event) => editRow(i, { basic: event.target.value })}
              />
            </label>
            <label>
              우수
              <textarea
                rows={2}
                value={row.strong}
                onChange={(event) => editRow(i, { strong: event.target.value })}
              />
            </label>
          </div>
        </div>
      ))}
      <div className="between">
        <button
          className="text-link"
          onClick={() =>
            update({
              criteria: [
                ...exam.criteria,
                {
                  goal: exam.criteria[0].goal,
                  name: '',
                  points: 10,
                  basic: '',
                  strong: '',
                },
              ],
            })
          }
        >
          <Plus size={16} />
          항목 추가
        </button>
        <button
          className="secondary compact"
          disabled={!isValidRubric(exam.criteria)}
          onClick={() => setPreview(!preview)}
        >
          모의 채점
        </button>
      </div>
      {preview && (
        <div className="notice">
          <b>예시 답안 · 첫 항목 우수, 두 번째 기본, 나머지 미충족</b>
          <p>
            초안 {simulate(baseline)}점 → 현재 {simulate(exam.criteria)}점
          </p>
        </div>
      )}
      {!isValidRubric(exam.criteria) && (
        <small role="alert" className="warning">
          모든 평가 항목과 수준별 기준을 입력하고 배점 합계를 100점으로 맞춰
          주세요.
        </small>
      )}
    </>
  );
}
function Picks({
  exam,
  update,
  selected,
}: {
  exam: Exam;
  update: EditorProps['update'];
  selected: Problem[];
}) {
  const [requested, setRequested] = useState(false);
  const suggestions = recommendExam(exam);
  const minutes = selected.reduce((sum, p) => sum + p.minutes, 0);
  function change(change: Partial<Exam>) {
    setRequested(false);
    update({ ...change, ids: [] });
  }
  return (
    <>
      <h2>문제은행에서 추천 받기</h2>
      <div className="form-pair">
        <label>
          난이도
          <select
            value={exam.level}
            onChange={(event) => change({ level: event.target.value })}
          >
            <option value="">전체</option>
            {LEVELS.map((level) => (
              <option key={level}>{level}</option>
            ))}
          </select>
        </label>
        <label>
          제한 시간(분)
          <input
            type="number"
            min={1}
            max={600}
            value={exam.time || ''}
            onChange={(event) => change({ time: Number(event.target.value) })}
          />
        </label>
      </div>
      <button
        className="secondary"
        disabled={
          exam.time < 1 || exam.time > 600 || !Number.isInteger(exam.time)
        }
        onClick={() => setRequested(true)}
      >
        <Sparkles size={17} />
        Agent 추천 요청
      </button>
      {(requested || exam.ids.length > 0) && (
        <>
          <div className="between">
            <b>추천 문제 {suggestions.length}개</b>
            <span className="line">
              <Clock3 size={16} />
              {minutes} / {exam.time}분
            </span>
          </div>
          {!suggestions.length && (
            <p>조건에 맞는 문제가 없습니다. 난이도나 제한 시간을 조정하세요.</p>
          )}
          {suggestions.map((problem) => (
            <button
              className="choice pick"
              aria-pressed={exam.ids.includes(problem.id)}
              key={problem.id}
              onClick={() =>
                update({ ids: toggleSelection(exam.ids, problem.id) })
              }
            >
              <div>
                <small>
                  {problem.level} · {problem.minutes}분 · {problem.goal}
                </small>
                <h3>{problem.title}</h3>
                <p>
                  평가 항목 ·{' '}
                  {exam.criteria
                    .filter((row) => row.goal === problem.goal)
                    .map((row) => row.name)
                    .join(', ')}
                </p>
                <small>추천 근거 · {problem.rubric.join(' / ')}</small>
              </div>
              <Check />
            </button>
          ))}
          {minutes > exam.time && (
            <p className="warning">
              제한 시간을 초과했습니다. 문제를 제외하거나 시간을 조정하세요.
            </p>
          )}
        </>
      )}
    </>
  );
}

function Interview({ exam }: { exam: Exam }) {
  const { profile } = useLearner();
  const [criterion, setCriterion] = useState(0);
  const [source, setSource] = useState(0);
  const [show, setShow] = useState(false);
  const row = exam.criteria[criterion];
  const records = profile.history.filter((record) =>
    exam.ids.includes(record.id),
  );
  const sampleProblem = PROBLEMS.find(
    (problem) => exam.ids.includes(problem.id) && problem.goal === row.goal,
  );
  const example = sampleProblem
    ? '“' +
      sampleProblem.title +
      '” 문제에서 ' +
      row.name +
      ' 단계를 먼저 진행했습니다. ' +
      sampleProblem.rubric[0] +
      ' 결과를 근거로 다음 작업을 정했습니다.'
    : row.basic;
  const answer = records[source - 1]?.answer ?? example;
  const interview = getInterview(row, answer);
  return (
    <>
      <h2>역량별 면접 질문</h2>
      <p>저장한 {exam.role} 평가의 기준과 응시 답안을 함께 검토하세요.</p>
      <label className="field">
        응시 답안
        <select
          value={source}
          onChange={(event) => {
            setShow(false);
            setSource(Number(event.target.value));
          }}
        >
          <option value={0}>예시 답안</option>
          {records.map((record, index) => (
            <option value={index + 1} key={record.submitted}>
              {PROBLEMS.find((problem) => problem.id === record.id)?.title} ·{' '}
              {new Date(record.submitted).toLocaleString('ko-KR')}
            </option>
          ))}
        </select>
      </label>
      <p className="prose notice">{answer}</p>
      <label className="field">
        평가 역량
        <select
          value={criterion}
          onChange={(event) => {
            setShow(false);
            setCriterion(Number(event.target.value));
          }}
        >
          {exam.criteria.map((entry, i) => (
            <option key={i} value={i}>
              {entry.goal} · {entry.name}
            </option>
          ))}
        </select>
      </label>
      <small>우수 기준 · {row.strong}</small>
      <button className="primary" onClick={() => setShow(true)}>
        <Sparkles size={18} />
        면접 질문 생성
      </button>
      {show && (
        <div className="stack" role="status">
          <h3>참고한 답안 구절</h3>
          <p>{interview.quote}</p>
          <h3>후속 질문</h3>
          <p className="prose">{interview.question}</p>
        </div>
      )}
    </>
  );
}
export default function Admin() {
  const {
    value: exams,
    setValue: setExams,
    isReady,
    hasError,
  } = useLocalState('project-c:exams:1', savedExamsSchema, []);
  const [exam, setExam] = useState(EXAMPLE);
  const [step, setStep] = useState(0);
  const [editing, setEditing] = useState(-1);
  const [revision, setRevision] = useState(0);
  const selected = PROBLEMS.filter((problem) => exam.ids.includes(problem.id));
  function go(next: number) {
    setStep(next);
    window.scrollTo(0, 0);
  }
  function update(change: Partial<Exam>) {
    setExam((current) => ({ ...current, ...change }));
  }
  function save(next: number) {
    const index = editing < 0 ? exams.length : editing;
    setExams(
      editing < 0
        ? [...exams, exam]
        : exams.map((saved, i) => (i === index ? exam : saved)),
    );
    setEditing(index);
    go(next);
  }
  function open(index: number) {
    const saved = exams[index];
    setExam(saved ?? EXAMPLE);
    setEditing(index);
    setRevision(revision + 1);
    go(saved ? (saved.ids.length ? 3 : 2) : 0);
  }
  return (
    <div className="page stack">
      <div className="between">
        <h1>기업 관리</h1>
        <button className="secondary compact" onClick={() => open(-1)}>
          <Plus size={16} />새 평가
        </button>
      </div>
      <small>
        기업용 데모 · Agent 추천과 질문 생성은 예시 규칙을 사용합니다. 실제
        지원자 개인정보는 입력하지 마세요.
      </small>
      {hasError && (
        <p className="warning">
          저장 공간을 사용할 수 없습니다. 이 창에서만 변경 사항이 유지됩니다.
        </p>
      )}
      <div className="admin-grid">
        <aside>
          <ol className="steps">
            {STEPS.map((name, index) => (
              <li key={name} aria-current={index === step ? 'step' : undefined}>
                <span>{index + 1}</span>
                {name}
              </li>
            ))}
          </ol>
          <h3>저장한 평가</h3>
          {!exams.length && (
            <small>저장한 기준표와 문제 세트가 여기에 표시됩니다.</small>
          )}
          {exams.map((saved, i) => (
            <button
              className="saved"
              key={i}
              aria-pressed={i === editing}
              onClick={() => open(i)}
            >
              {saved.role}
              <small>
                {saved.ids.length ? saved.ids.length + '문제' : '기준표'}
              </small>
            </button>
          ))}
        </aside>
        <div className="panel stack" key={revision}>
          {step === 0 && (
            <>
              <JobForm exam={exam} update={update} />
              <button
                className="primary"
                disabled={!exam.role.trim() || !exam.expectation.trim()}
                onClick={() => {
                  update({ criteria: buildCriteria(exam), ids: [] });
                  go(1);
                }}
              >
                <Sparkles size={17} />
                기준표 생성
              </button>
            </>
          )}
          {step === 1 && (
            <RubricEditor
              exam={exam}
              update={(change) => update({ ...change, ids: [] })}
            />
          )}
          {step === 2 && (
            <Picks exam={exam} update={update} selected={selected} />
          )}
          {step === 3 && (
            <>
              <div className="notice">
                <b>저장된 문제 세트 · {selected.length}문제</b>
                {selected.map((problem) => (
                  <p key={problem.id}>{problem.title}</p>
                ))}
              </div>
              <Interview exam={exam} />
            </>
          )}
          {step > 0 && (
            <div className="actions">
              <button className="secondary" onClick={() => go(step - 1)}>
                이전 단계
              </button>
              {step === 1 && (
                <button
                  className="primary"
                  disabled={!isReady || !isValidRubric(exam.criteria)}
                  onClick={() => save(2)}
                >
                  기준표 저장
                  <ArrowRight size={17} />
                </button>
              )}
              {step === 2 && (
                <button
                  className="primary"
                  disabled={
                    !selected.length ||
                    selected.reduce((sum, p) => sum + p.minutes, 0) > exam.time
                  }
                  onClick={() => save(3)}
                >
                  문제 세트 저장
                  <ArrowRight size={17} />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
