import { parse, type HTMLElement } from 'node-html-parser';
import type { PracticeManifest } from './practice-catalog';

export const TOSS_CHALLENGE = 'https://toss.im/career/designer-challenge-2026';

function readText(element: HTMLElement | null): string {
  return element?.text.trim().replace(/\s+/g, ' ') ?? '';
}

/** 모집 일정이나 후기 없이 과제 영역의 텍스트만 읽는다. 외부 HTML을 화면에 주입하지 않는다. */
export async function getTossStatement(
  local: PracticeManifest,
): Promise<PracticeManifest> {
  try {
    const response = await fetch(TOSS_CHALLENGE, {
      cache: 'force-cache',
      signal: AbortSignal.timeout(4000),
      redirect: 'error',
    });
    if (!response.ok) return local;
    const page = parse(await response.text());
    const task = page.querySelector('#task-detail');
    const evaluation = page.querySelector('#evaluation');
    if (!task || !evaluation) return local;
    const title = readText(task.querySelector('.task-heading'));
    const paragraphs = task
      .querySelectorAll('.task-detail-body p')
      .map(readText);
    const submission = task.querySelector('[data-toggle-section="submission"]');
    const notice = task.querySelector('[data-toggle-section="notice"]');
    const content = submission?.parentNode;
    const [questions, links] = content?.querySelectorAll('ul') ?? [];
    const [intro, linkTitle] =
      content?.querySelectorAll('p').map(readText) ?? [];
    const prompts = questions?.querySelectorAll('li').map(readText) ?? [];
    const list = links?.querySelectorAll('li').map(readText) ?? [];
    const instructions =
      notice?.parentNode.querySelectorAll('li').map(readText) ?? [];
    const evaluationTitle = readText(evaluation.querySelector('h2'));
    const criteria = evaluation.querySelectorAll('.eval-row').map((row) => {
      const label = readText(row.querySelector('.eval-label'));
      const description = readText(row.querySelector('.eval-desc'));
      return label && description ? label + ' · ' + description : '';
    });

    // 페이지 구조나 질문이 바뀌면 기존 제출란에 다른 질문을 연결하지 않는다.
    const expected = local.sections.find((section) => section.collectAnswers);
    if (
      !expected ||
      title !== local.title ||
      paragraphs.length !== 3 ||
      !submission ||
      !notice ||
      !intro ||
      !linkTitle ||
      prompts.length !== expected.items.length ||
      !prompts.every((prompt, index) => prompt === expected.items[index]) ||
      list.length !== 2 ||
      instructions.length !== 6 ||
      criteria.length !== 3 ||
      ![
        ...paragraphs,
        ...list,
        ...instructions,
        evaluationTitle,
        ...criteria,
      ].every(Boolean)
    ) {
      return local;
    }
    return {
      ...local,
      request: paragraphs.join('\n\n'),
      sections: [
        {
          title: readText(submission),
          intro,
          items: prompts,
          collectAnswers: true,
        },
        { title: linkTitle, items: list },
        { title: readText(notice), items: instructions },
        { title: evaluationTitle, items: criteria },
      ],
    };
  } catch {
    // 지원 페이지가 닫히거나 요청에 실패해도 같은 질문과 제출 조건을 유지한다.
    return local;
  }
}
