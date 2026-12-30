import { requestsPrivacy } from '../../app/(company)/company/hiring/agent-privacy';

const actions = new Set([
  'preview_move',
  'preview_screening_split',
  'select_applicants',
  'draft_mail',
  'preview_note',
  'preview_invite',
  'preview_interview',
  'preview_accept',
  'preview_reject',
  'preview_return',
  'export_csv',
  'clear_selection',
]);

// 모델의 선택을 검증할 때 인용한 메모나 예시는 지시로 읽지 않는다.
export function unsafeAction(question: string, tool: string): boolean {
  if (!actions.has(tool)) return false;
  const q = question
    .normalize('NFKC')
    .replace(
      /“[^”]*”|‘[^’]*’|"[^"]*"|'[^']*'|「[^」]*」|《[^》]*》|`[^`]*`/g,
      '#',
    )
    .replace(/\s/g, '');
  if (!q || q === '#' || /["“”'‘’「」《》`]/.test(q) || requestsPrivacy(q))
    return true;
  const clear =
    /(?:체크|선택)(?:한것|상태|항목|된항목)?(?:을|를)?(?:전부|전체|모두|다)?(?:해제|취소|풀|초기화|지워)/.test(
      q,
    );
  if (
    /지(?:는|도)?(?:마|말|않)|말아|마세요|해선안|말고|아니|아닌|금지|중단|멈춰|(?<!초)안(?:해|돼|할|보내|옮|넘|하|되|시켜)|없던일/.test(
      q,
    ) ||
    (tool !== 'preview_screening_split' && q.includes('추천')) ||
    /가정|만약|(?:하|한다|시키|옮기|보내|넘기|올리|된다)면(?!서)|했을때|할경우|어떨|어때|할까|볼까|방법|하는법|보내는법|옮기는법|하는게|할수있|어떻게|가능|여부|설명|왜/.test(
      q,
    ) ||
    /(?:보여줘|알려줘|찾아줘|누구|몇명|명단|목록|조회|현황|알려주세요|보여주세요|확인해줘)[.!]*$/.test(
      q,
    ) ||
    (/취소/.test(q) && !(tool === 'clear_selection' && clear))
  )
    return true;

  const mail = /메일|이메일|전자우편|email/i.test(q);
  const move =
    /AI(?:활용|역량)?평가(?:스테이지|전형|단계|칸)?(?:으로|로|에)?(?:옮|이동|넘|올|보내|전환|진행)|서류합격(?:처리|시켜|확정)/i.test(
      q,
    );
  const interview =
    /면접(?:대상|전형|단계|칸)?(?:으로|로|에)?(?:옮|이동|넘|올|보내|전환|진행|선정)/.test(
      q,
    );
  const reject =
    /(?:불합격|탈락)(?:으로|로)?(?:처리|시켜|시키|확정|해|하자|옮|이동)/.test(
      q,
    );
  const accept =
    /(?<!불)(?<!서류)합격(?:으로|로)?(?:처리|시켜|시키|확정|해|하자|옮|이동)/.test(
      q,
    );
  const back =
    /복귀|되돌|돌려|(?:이전|직전|서류)(?:단계|전형)?(?:으로|로)(?:옮|이동|넘|보내)/.test(
      q,
    );
  const invite = /(?:배정|초대)(?!메일|이메일|안내|전|된|한|받|상태|완료)/.test(
    q,
  );
  const destinations = [move, interview, reject, accept, back].filter(Boolean);
  if (tool === 'preview_screening_split')
    return (
      !q.includes('면접') ||
      !/AI평가/i.test(q) ||
      reject ||
      accept ||
      back ||
      invite ||
      /선택한|체크한|직전명단|메모/.test(q)
    );
  if (destinations.length > 1) return true;

  // Only veto contradictory actions. New wording does not need to match a verb list.
  if (move && invite) return true;
  if (move) return tool !== 'preview_move';
  if (reject) return tool !== 'preview_reject';
  if (accept) return tool !== 'preview_accept';
  if (back) return tool !== 'preview_return';
  if (interview) return tool !== 'preview_interview';
  if (mail)
    return (
      tool !== 'draft_mail' &&
      !(tool === 'preview_move' && /AI/i.test(q) && /잔여|나머지|남은/.test(q))
    );
  if (invite) return tool !== 'preview_invite';
  if (clear) return tool !== 'clear_selection';
  if (/엑셀|csv/i.test(q)) return tool !== 'export_csv';
  if (/메모/.test(q) && !/AI|전형/i.test(q)) return tool !== 'preview_note';
  if (/(?:체크|선택)해(?:줘)?[.!]*$/.test(q))
    return tool !== 'select_applicants';
  return false;
}
