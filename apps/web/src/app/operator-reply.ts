export function getOperatorReply(text: string, previous?: string): string {
  const question = text.replace(/\s/g, '');
  if (/감사|고마워|수고하/.test(question) && !question.includes('?')) {
    return '네, 감사합니다!';
  }
  if (/길드|정산/.test(question)) {
    return '길드 정산 내역은 길드장만 볼 수 있어요. 제가 확인하긴 어려워요.';
  }
  if (/골드|거래|송금|모래/.test(question)) {
    return /비슷|어떤경우|정상|이유|혹시/.test(question)
      ? '길드에서 정산할 때 가끔 그래요. 이번에도 그런지는 모르겠어요.'
      : '한 계정에 골드가 몰렸다는 신고를 봤어요. 이유는 저도 모르겠어요.';
  }
  if (/가격|광석|시세/.test(question)) {
    return '광산이 열린 뒤 2주 동안 가격이 40% 떨어졌어요. 원인은 아직 모르겠어요.';
  }
  if (/매크로|자동사냥|정책|제재기준/.test(question)) {
    return '게임에서 제공하는 자동 사냥은 허용돼요.';
  }
  if (/몇건|몇명|통계|신고량/.test(question)) {
    return '정확한 숫자는 지금 말씀드리기 어려워요.';
  }
  if (
    /메모|인수인계|교대|보류/.test(question) ||
    (/루나/.test(previous ?? '') && /왜|다시|이유|이어/.test(question))
  ) {
    return '메모는 각자 자기 PC에 적어 둬요. 앞 근무자가 왜 보류했는지 바로 알기 어려워요.';
  }
  if (
    /불편|번거|어려|힘들|힘든|힘드|불만|애로|어렵|시간이|기억에|손이많|루나|사례|문제점|가장|오래걸/.test(
      question,
    )
  ) {
    return '오늘은 루나 건이요. 오전에 다른 분이 보류하셨는데 저도 처음부터 다시 봤어요.';
  }
  if (/어떻게|과정|현재|방식|흐름|순서|절차|업무|평소|어떤일/.test(question)) {
    return '신고를 읽고 캐릭터를 검색해요. 신고 내용에 따라 전투 기록이나 거래 내역을 따로 열어 봐요.';
  }
  if (/요청|원하|필요|만들|도구|웹앱|개선|기능|어떤문제/.test(question)) {
    return '밀린 신고를 조사할 때 쓸 웹앱이 필요해요.';
  }
  if (/신고|광산|사냥/.test(question)) {
    return '같은 자리에서 밤새 사냥하는 캐릭터에 대한 신고가 늘었어요.';
  }
  if (/안녕|반갑/.test(question)) {
    return '안녕하세요! 라이브 운영팀 김운영입니다.';
  }
  return '그 부분은 제가 잘 모르겠어요.';
}
