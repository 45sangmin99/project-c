import { audienceIds, audiencePlan } from './agent-audience';
import { z } from 'zod';
import { jobStep, type Step } from '../../../../lib/hiring-plan';
import type { Applicant, Context, Finding } from './agent-tools';

const email = z.email().max(254);

export function mailRecipients(people: Applicant[]) {
  const addresses = new Set<string>();
  let missing = 0;
  for (const person of people) {
    const address = person.email.trim().toLowerCase();
    if (email.safeParse(address).success) addresses.add(address);
    else missing++;
  }
  return { addresses: [...addresses], missing };
}

export function prepareGroupMail(
  request: string,
  ctx: Context,
  source: Step['from'],
  last?: Finding,
  title = '채용',
): Finding | string | undefined {
  const command = request.match(
    /^(.*?)(?:이메일|메일)(?:을|도|좀)?(?:초안)?(?:보내|발송|작성|써|만들어|준비)(?:기|하기|자|줘|요|주세요|자고|하자|해|해줘|해주세요|죠)?[.!]*$/i,
  );
  if (!command) return;
  const prefix = command[1];
  const directed = prefix.match(/^(.+?)(?:한테|에게|께)(?:모두|전부|다)?(.*)$/);
  const topic = prefix.match(
    /(?:면접(?:일정|시간)?(?:조율|안내|요청|제안|초대)?|AI평가(?:안내|초대)|서류접수안내|전형결과안내)$/i,
  );
  const purpose = directed ? directed[2] : (topic?.[0] ?? '');
  const standard =
    /^(?:면접(?:일정|시간)?(?:조율|안내|요청|제안|초대)?|AI평가(?:안내|초대)?|서류접수안내|전형결과안내)?$/i.test(
      purpose,
    );
  const subject = directed
    ? directed[1]
    : prefix.slice(0, prefix.length - purpose.length);
  const named = ctx.people.filter(
    (p) => p.name && [p.name, p.name + '님', p.name + '씨'].includes(subject),
  );
  if (named.length > 1)
    return '동명이인이 있어요. 보드에서 수신자를 선택해 주세요.';
  const reference =
    /^(?:(?:이|그|해당|선택한|선택된|체크한|체크된|방금선택한|방금옮긴)(?:사람|분|지원자|후보|명단)?(?:들)?)?$/.test(
      subject,
    );
  const plan =
    !named.length && !reference ? audiencePlan(subject, ctx) : undefined;
  // 복수 작업은 기존 계획기가 조회 결과를 각 작성 단계에 전달한다.
  if (!plan && /질문|분석하고|비교하고|요약하고|작성하고|만들고/.test(subject))
    return;
  if (!named.length && !reference && !plan)
    return '수신자 조건을 모두 확인하지 못했어요. 먼저 받을 사람을 선택해 주세요.';
  const useSelection =
    source === 'selected' ||
    (ctx.selected.size > 0 && (!subject || !last || last.boardSelection));
  const ids = plan
    ? audienceIds(plan, ctx)
    : named.length
      ? named.map((p) => p.id)
      : useSelection
        ? [...ctx.selected]
        : last?.ids;
  if (!ids?.length)
    return plan
      ? '조건에 맞는 수신자가 없어요.'
      : '메일을 받을 지원자를 보드에서 선택해 주세요.';
  const stage = plan?.find((s) => s.stage)?.stage;
  const wanted = new Set(ids);
  const people = ctx.people.filter((p) => wanted.has(p.id));
  if (people.length !== ids.length)
    return '지원자 명단이 바뀌었어요. 수신자를 다시 선택해 주세요.';
  const { addresses, missing } = mailRecipients(people);
  const count = ids.length.toLocaleString('ko-KR');
  const summary = !addresses.length
    ? '대상 ' + count + '명 · 등록된 이메일 주소가 없어요.'
    : '대상 ' +
      count +
      '명 중 중복을 제외한 수신 주소는 ' +
      addresses.length +
      '개예요.' +
      (missing
        ? ' 주소를 확인할 수 없는 ' + missing + '명은 제외했어요.'
        : '') +
      ' 메일 앱에서 숨은참조로 작성해 주세요.';
  return {
    step: jobStep.parse({
      from: plan || named.length ? 'all' : useSelection ? 'selected' : 'last',
      stage,
      show: 'summary',
      brief: standard ? undefined : purpose.slice(0, 800),
    }),
    ids: [...ids],
    details: [],
    summary: stage ? stage + ' · ' + summary : summary,
    boardSelection: !!plan && /선택하고|선택해서/.test(subject),
    mail: true,
    mailDraft: mailDraft(title, people, ctx, purpose),
  };
}

export function mailDraft(
  title: string,
  people: Applicant[],
  ctx: Context,
  purpose = '',
) {
  const stages = new Set(people.map((p) => p.stage));
  const stage =
    purpose === '일반'
      ? undefined
      : purpose === '서류탈락'
        ? '불합격'
        : /면접/.test(purpose)
          ? '면접'
          : /^AI평가/i.test(purpose)
            ? 'AI 평가'
            : purpose === '서류접수안내'
              ? '서류'
              : stages.size === 1
                ? people[0].stage
                : undefined;
  const name = people.length === 1 ? people[0].name + ' 님, ' : '';
  const greeting =
    name +
    '안녕하세요. ' +
    title
      .replace(/^\[공개채용\]\s*/, '')
      .replace(/채용$/, '')
      .trim() +
    ' 채용 담당자입니다.';
  let subject = '채용 전형 안내';
  let message =
    '채용에 지원해 주셔서 감사합니다. 전형 진행 상황과 다음 절차는 개별적으로 안내드리겠습니다.';
  if (stage === 'AI 평가') {
    subject = 'AI 평가 안내';
    const entries = people.map((p) => ctx.entries.get(p.id));
    const ends = new Set(entries.map((e) => e?.end));
    const end = entries[0]?.end;
    const deadline =
      ends.size === 1 && end && Date.parse(end) > Date.now()
        ? new Date(end).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })
        : undefined;
    message =
      entries.every((e) => e?.state === '미응시') && deadline
        ? 'AI 평가 응시 기간을 안내드립니다. ' +
          deadline +
          '(한국 시간)까지 평가를 완료해 주세요. 응시에 어려움이 있으시면 이 메일로 회신해 주세요.'
        : entries.every((e) => !e) && people.every((p) => !p.inviteId)
          ? '다음 전형은 AI 평가입니다. 응시 일정과 접속 방법은 별도로 안내드리겠습니다.'
          : '현재 AI 평가 전형이 진행 중입니다. 응시 일정이나 진행 과정에 대해 궁금하신 점은 이 메일로 회신해 주세요.';
  } else if (stage === '면접') {
    subject = '면접 일정 조율 요청';
    message =
      '면접 일정을 조율하고자 연락드립니다. 참석 가능한 날짜와 시간대를 두세 가지 적어 이 메일로 회신해 주세요.\n\n보내주신 일정을 확인한 뒤 확정된 시간과 면접 진행 방법을 안내드리겠습니다.';
  } else if (stage === '서류') {
    subject = '지원서 접수 안내';
    message =
      '지원서를 잘 받았습니다. 보내주신 자료를 검토한 뒤 서류 전형 결과를 개별적으로 안내드리겠습니다.';
  } else if (stage === '불합격') {
    subject = '전형 결과 안내';
    message =
      '소중한 시간을 내어 전형에 참여해 주셔서 감사합니다. 아쉽게도 이번 채용에서는 함께하기 어렵게 되었습니다. 앞으로의 도전을 진심으로 응원하겠습니다.';
  } else if (stage === '합격') {
    subject = '최종 합격 안내';
    message =
      '최종 합격을 진심으로 축하드립니다. 입사에 필요한 서류와 이후 절차는 별도로 안내드리겠습니다.';
  }
  return {
    subject: title + ' · ' + subject,
    body: [greeting, message, '감사합니다.'].join('\n\n'),
  };
}

export function composeLink(
  addresses: string[],
  subject: string,
  body: string,
) {
  const content =
    'subject=' +
    encodeURIComponent(subject.replace(/[\r\n]/g, ' ')) +
    '&body=' +
    encodeURIComponent(body.replace(/\r?\n/g, '\r\n'));
  const href =
    'mailto:?bcc=' +
    addresses.map((a) => encodeURIComponent(a)).join(',') +
    '&' +
    content;
  return addresses.length && href.length <= 1800 ? href : undefined;
}
