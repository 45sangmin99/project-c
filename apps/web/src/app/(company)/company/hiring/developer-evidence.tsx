import {
  cohort,
  task,
  developerResult,
  criteria,
  caseGroups,
  skills,
  weights,
} from './developer-results';
import s from './developer-evidence.module.css';
export function DeveloperEvidence({ index }: { index: number }) {
  const { evidence, points } = developerResult(index);
  return (
    <div className={s.evidence}>
      <small>신입 개발자 공채 · 공통 과제 · 시연</small>
      <h3>{task.title}</h3>
      <p>{task.scenario}</p>
      <details>
        <summary>출제 기준과 원본 자료</summary>
        <b>인재상</b>
        <p>{cohort.idealCandidate}</p>
        <b>평가 기준</b>
        <p>{task.criteria.find((c) => c.skill === '결과물')?.description}</p>
        {task.resources.map((r) => (
          <div key={r.name}>
            <b>{r.name}</b>
            <pre>{r.content}</pre>
          </div>
        ))}
      </details>
      <h4>제출물</h4>
      <p>{evidence.decision}</p>
      <h4>AI에 입력한 요청</h4>
      <blockquote>{evidence.prompt}</blockquote>
      <h4>지원자의 검증 기록</h4>
      <p>{evidence.proof}</p>
      <h4>제출물 검토 결과</h4>
      {caseGroups.map((group) => {
        const count = group.cases.filter((c) => evidence.tests[c.index]).length;
        return (
          <div key={group.name} className={s.cases}>
            <div className={s.heading}>
              <b>{group.name}</b>
              <span>
                {count} / {group.cases.length} 통과
              </span>
            </div>
            {group.cases.map((c) => {
              const passed = evidence.tests[c.index];
              return (
                <div key={c.index} className={s.check}>
                  <div>
                    <b>{c.label}</b>
                    <small>
                      기대　{c.expected}　·　결과　
                      {passed ? c.expected : c.failed}
                    </small>
                  </div>
                  <strong data-pass={passed}>{passed ? '통과' : '실패'}</strong>
                </div>
              );
            })}
          </div>
        );
      })}
      <p>{evidence.limit}</p>
      <details>
        <summary>항목별 채점 근거</summary>
        {criteria.map((item, i) => (
          <div key={skills[i]}>
            <b>
              {skills[i]} · {points[i]} / {weights[i]}점
            </b>
            <p>{item.scoringGuide}</p>
          </div>
        ))}
      </details>
    </div>
  );
}
