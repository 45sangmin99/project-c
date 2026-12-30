import type { Surface, HomeRow, AppState } from './home-schema';

function problem(row: HomeRow) {
  const { id, problemId, title, client, role, brief, duration, submitted } =
    row;
  const state = row.state
    ? {
        new: '미응시',
        paused: '일시정지',
        'in-progress': '진행 중',
        submitted: '제출',
        completed: '완료',
      }[row.state]
    : '미응시';
  return {
    id,
    problemId,
    title,
    client,
    role,
    brief,
    duration,
    submitted: submitted ?? '',
    state,
  };
}
function shift(month: string, step: number) {
  const first = new Date(month + '-01T00:00:00Z');
  first.setUTCMonth(first.getUTCMonth() + step);
  return first.toISOString().slice(0, 7);
}

// 전달하는 것은 읽기 전용 데이터의 직렬화 사본이다. 사용자 식별자, 답안, 토큰, 외부 URL은 포함하지 않는다.
export function appData(app: Surface, state: AppState) {
  const problems = app.problems.map(problem);
  const attempts = problems.filter((p) => p.state !== '미응시');
  const jobs = app.jobs.map(
    ({
      id,
      company,
      position,
      role,
      stage,
      detail,
      start,
      deadline,
      problemId,
    }) => ({
      id,
      company,
      position,
      role,
      stage,
      detail,
      start: start ?? '',
      deadline: deadline ?? '',
      problemId,
      problem: problemId
        ? problems.find((p) => p.problemId === problemId)
        : undefined,
    }),
  );
  const today = app.today;
  const month =
    typeof state.month === 'string' &&
    /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(state.month)
      ? state.month
      : today.slice(0, 7);
  const first = new Date(month + '-01T00:00:00Z');
  const end = new Date(first);
  end.setUTCMonth(first.getUTCMonth() + 1, 0);
  const days = Array.from({ length: end.getUTCDate() }, (_, index) => {
    const day = index + 1;
    const date = month + '-' + String(day).padStart(2, '0');
    return {
      day,
      date,
      weekday: (first.getUTCDay() + index) % 7,
      starts: jobs.filter((j) => j.start === date),
      deadlines: jobs.filter((j) => j.deadline === date),
      jobs: jobs.filter(
        (j) =>
          j.start === date ||
          j.deadline === date ||
          (j.start && j.deadline && j.start < date && j.deadline > date),
      ),
      attempts: attempts.filter((p) => p.submitted === date),
    };
  });
  const selected =
    days.find((d) => d.date === state.date) ??
    days.find((d) => d.date === today) ??
    days.find((d) => d.attempts.length || d.jobs.length) ??
    days[0];
  return {
    today,
    jobs,
    problems,
    attempts,
    month,
    days,
    selected,
    prev: month === '1000-01' ? month : shift(month, -1),
    next: month === '9999-12' ? month : shift(month, 1),
  };
}
