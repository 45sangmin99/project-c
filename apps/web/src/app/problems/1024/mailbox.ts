import { z } from 'zod';

export const REQUEST = 'handoff';
export const MAILBOXES = {
  inbox: '받은 편지함',
  flagged: '깃발 표시',
  sent: '보낸 편지함',
  archive: '아카이브',
  operations: '라이브 운영',
  updates: '배포 알림',
  files: '첨부 파일',
};
export type Mailbox = keyof typeof MAILBOXES;
export type Letter = {
  id: string;
  sender: string;
  team: string;
  time: string;
  subject: string;
  paragraphs: string[];
  to: string;
  cc?: string;
  files?: string[];
  reference?: {url: string; title: string};
  group?: 'operations' | 'updates';
};

export const INBOX: Letter[] = [
  {
    id: REQUEST,
    sender: '김운영',
    team: '라이브 운영팀',
    to: '나',
    cc: '최수진, 박지호',
    group: 'operations',
    time: '오후 6:12',
    subject: '동부 광산 신고, 야간조에 넘기기 전에',
    paragraphs: [
      '안녕하세요. 라이브 운영팀 김운영입니다.',
      '오늘 오후에 루나 건을 처음부터 다시 봤어요. 오전에 이미 한 번 보류한 건데, 왜 보류했는지 알 수가 없어서요. 그사이 같은 캐릭터 신고가 또 들어왔고요.',
      '오늘 들어온 신고 117건 중 루나 건만 86건이에요. 골드가 한꺼번에 들어왔다는 모래 건은 아직 열어 보지도 못했습니다.',
      '저희가 교대하면서 같이 쓸 수 있는 신고 조사용 웹앱을 만들어 주실 수 있을까요? 오늘 야간조에 넘기기 전에 제가 이 여섯 계정으로 먼저 써 보고 싶어요.',
    ],
    files: ['reports.csv', 'users.csv'],
  },
  {
    id: 'export',
    sender: '박지호',
    team: '데이터플랫폼팀',
    to: '김운영',
    cc: '나, 라이브 운영팀',
    group: 'operations',
    time: '오후 6:04',
    subject: 'Re: 광산 계정 6개 로그 추출 요청',
    paragraphs: [
      '운영 님, 오후 6시 기준으로 뽑아 뒀습니다. 오늘 들어온 신고 중 동부 광산 쪽만 추리니 계정이 여섯 개네요.',
      '전투 기록은 종료 시각 기준 직전 24시간 합계입니다. 어제 같은 시각 자료도 같이 넣었어요. 이동 좌표는 2분 간격으로만 남아 있어서 사이에 어디를 거쳤는지는 알 수 없습니다.',
      '거래 내역은 화면에 보이는 목록 대신 원장에서 가져왔어요. 좌표 확인하실 때 필요한 지도랑 규격은 동부 광산 폴더에 같이 뒀습니다.',
    ],
    files: ['combat.csv', 'movement.csv', 'trades.csv', 'world_map.json', 'map_spec.md'],
  },
  {
    id: 'shift',
    sender: '최수진',
    team: '라이브 운영팀',
    to: '야간 운영조',
    cc:'김운영, 나',
    group: 'operations',
    time: '오후 5:38',
    subject: '12/23 교대 메모 · 루나 / 모래',
    paragraphs: [
      '루나(U104)는 오전에 보류로 넘긴 건입니다. 오후 2시 40분에 같은 캐릭터로 또 접수됐어요. 마지막 신고 번호는 86입니다.',
      '모래(U731)는 오전 9시 4분부터 30만 골드씩 입금이 반복된 계정입니다. 거래소 화면에 두 줄씩 보이던 오류랑 관련이 있는지 지호 님께 확인 중이에요.',
      '두 건 다 아직 이용 제한은 걸지 않았습니다. 야간조에서 이어 보시면 누가 어디까지 확인했는지 남겨 주세요.',
    ],
    files: ['reports.csv','trades.csv'],
  },
  {
    id: 'market',
    sender: '경제 모니터링',
    team: '게임경제팀',
    to: '라이브 운영팀, 사내도구팀',
    group: 'operations',
    time: '오후 4:30',
    subject: '동부 광산 개방 2주차 시세 동향',
    paragraphs: [
      '12월 9일 개방 이후 2주 동안 희귀 광석 거래 가격이 40% 하락했습니다. 같은 기간 광산에서 밤새 사냥한다는 신고도 늘었습니다.',
      '가격 변동과 신고 사이에 관련이 있는지는 아직 확인하지 못했습니다. 내일 오전 회의에는 시세 추이와 조사 현황을 구분해서 가져가겠습니다.',
    ],
  },
  {
    id: 'hotfix',
    sender: '라이브 서비스팀',
    team: '배포 알림',
    to: '라이브 운영팀, 사내도구팀',
    group:'updates',
    time: '오전 11:03',
    subject: '[v4.2.1] 거래소 중복 표시 수정 완료',
    paragraphs: [
      '오늘 오전 11시 동부 광산 서버에 무점검 패치를 적용했습니다.',
      '같은 거래가 목록에 두 줄로 보이던 현상을 수정했습니다. 원장 대조 결과 실제 거래와 잔액에는 영향이 없었습니다.',
      '어제 정기 점검으로 자동 사냥 허용 지역도 변경됐습니다. 문의 대응 시 첨부한 업데이트 이력을 확인해 주세요.',
    ],
    files: ['patch_notes.md'],
  },
  {
    id: 'reference',
    sender: '이현서',
    team: '서비스정책팀',
    to: '라이브 운영팀, 사내도구팀',
    group:'operations',
    time:'어제',
    subject: '회의 때 말씀드린 타사 조사 사례',
    paragraphs: [
      '어제 회의 때 이야기 나온 메이플스토리 사례 공유드려요.',
      '2024년 9월 공개된 단속 결과를 보면, 여러 계정이 함께 비정상적인 행동을 반복한 사례를 조사해 404개 ID의 이용을 제한했다고 합니다. 조사할 때 게임 이용 기록과 접속 환경 등 여러 정보를 함께 검토한다고 설명하고 있어요.',
      '우리 쪽은 고객센터에 재검토 요청이 들어오면 당시 어떤 기록을 보고 판단했는지부터 찾게 됩니다. 다음 회의 때는 저희도 실제로 보류했던 건 하나를 놓고 이야기해 보면 좋겠습니다.',
    ],
    reference: { title: '메이플스토리 운영정책 위반 단속 결과 · 2024. 9. 5.', url: 'https://maplestory.nexon.com/News/Notice/Notice/145048' },
  },
];

export const mailSchema = z.object({
  unread: z.array(z.string()).default(['export', 'shift']),
  flagged: z.array(z.string()).default([]),
  archived: z.array(z.string()).default([]),
  replies: z.array(z.object({ original: z.string(), text: z.string(), time: z.string() })).default([]),
  drafts: z.record(z.string(),z.string()).default({}),
});
export type MailState = z.infer<typeof mailSchema>;

export function getLetters(folder: Mailbox, state: MailState, search: string): Letter[] {
  const query = search.trim().toLowerCase();
  const letters: Letter[] = folder === 'sent'
    ? state.replies.flatMap(({original, text, time}, index) => {
      const message = INBOX.find((entry) => entry.id === original);
      if (!message) return [];
      return [{id:'reply-'+index, sender:'나', team:'사내도구팀', to:message.sender, subject:'Re: '+message.subject.replace(/^Re: /,''), paragraphs:[text], time}];
    }).reverse()
    : INBOX.filter(({id, group, files}) => {
      if (folder === 'archive') return state.archived.includes(id);
      if (folder === 'flagged') return state.flagged.includes(id);
      if (folder === 'files') return Boolean(files?.length);
      if (folder === 'inbox') return !state.archived.includes(id);
      return group === folder;
    });
  return letters.filter((letter) => [letter.sender,letter.to,letter.subject,letter.team,...letter.paragraphs,...(letter.files??[])].join(' ').toLowerCase().includes(query));
}
