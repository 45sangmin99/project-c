import { writtenPrompt, type AttemptReplay } from '@project-c/contracts';

export function personalReplay(
  id: string,
  r: AttemptReplay,
  text: string | null,
  isTrial = false,
) {
  const { feedback, scores, next } = r.grade;
  const model = (r.model || r.provider || '').toLowerCase();
  const icon = model.includes('claude')
    ? 'claude.svg'
    : model.includes('codex')
      ? 'codex.png'
      : r.provider === 'antigravity'
        ? 'antigravity.png'
        : 'raon.svg';
  const evidence = { sha: 'submitted', path: r.file };
  const steps = r.turns.map(({ prompt, reply }, index) => {
    const note = r.notes.find((n) => n.turn === index + 1);
    return {
      prompt,
      replies: reply ? [reply] : undefined,
      evidence,
      promptHighlight: note?.promptHighlight,
      mark: note?.mark ?? String(index + 1),
      title: note?.title ?? '풀이 전체 피드백',
      review: note?.review ?? feedback.의도,
      retry: note?.retry || null,
    };
  });
  const last = {
    prompt: r.answer,
    question: r.question ?? writtenPrompt,
    evidence,
    mark: '끝',
    title: '서술형 답안',
    review: feedback.인지,
    retry: next,
  };
  return {
    attemptId: id,
    isTrial,
    exit:
      '/problems/' +
      r.problemId +
      (isTrial ? '/solve?trial=' : '/solve?attempt=') +
      id,
    icon,
    scores,
    partial: r.partial,
    technical: feedback.기술,
    steps: [...steps, last],
    trees: { submitted: { [r.file]: 'submitted' } },
    blobs: { submitted: text ?? '제출 파일을 불러오지 못했어요.' },
  };
}
