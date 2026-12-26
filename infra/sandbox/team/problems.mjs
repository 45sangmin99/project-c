// 공개 화면에는 자료의 설명만 있다. 여기서는 개인 정보가 없는 연습 데이터를 사용한다.
export const tasks = [
  ['1001', '겹치지 않는 회의 시간 찾기', '총무팀', 'calendars', '09:00~18:00 사이 모두 참석 가능한 30분 회의 두 개를 제안하세요. 종료 직후 다른 회의를 시작할 수 있습니다.',
    'member,start,end\nA,09:00,10:00\nB,09:30,10:30\nC,11:00,12:30\nA,13:00,15:00\nB,16:00,17:30'],
  ['1002', '갑자기 사라진 주문을 찾아라', '온라인 쇼핑몰', 'orders', '결제가 완료됐는데 주문 목록에 없는 건을 찾으세요. 취소와 중복 결제도 설명하세요.',
    'order_id,source,state,amount\nA01,payment,paid,5000\nA01,shop,created,5000\nA02,payment,paid,8500\nA03,payment,canceled,3000\nA04,payment,paid,9000\nA04,payment,paid,9000\nA04,shop,created,9000'],
  ['1003', '중복 주문을 걸러 매출 집계하기', '정산팀', 'orders', '주문별 가장 마지막 상태를 기준으로 결제가 완료된 주문의 총액을 구하세요. 중복 기록과 환불은 구분하세요.',
    'id,updated,state,won\nO1,09:00,paid,12000\nO2,10:00,paid,4000\nO1,09:00,paid,12000\nO2,11:00,refunded,4000\nO3,12:00,paid,7500'],
  ['1004', '떨어지기 전에 재료 주문하기', '동네 빵집', 'stock', '향후 3일간 재고가 부족할 품목과 최소 주문 수량을 구하세요. 단위는 그램입니다.',
    'ingredient,stock_g,daily_use_g\nflour,3000,1400\nsugar,900,300\nbutter,200,160\nsalt,800,40'],
  ['1005', '보강 수업 시간표 짜기', '학원 행정실', 'timetable', '수강생 두 명과 강사가 모두 가능한 1시간 보강 수업 일정을 찾으세요. 표는 참석 가능한 시간입니다.',
    'role,day,start,end\nteacher,Mon,14:00,17:00\nA,Mon,15:00,16:30\nB,Mon,14:00,16:00\nteacher,Tue,12:00,14:00\nA,Tue,14:00,15:00\nB,Tue,12:00,15:00'],
  ['1006', '흩어진 고장 신고 모으기', '시설 관리팀', 'reports', '같은 장소와 기기의 중복 신고를 묶고 미해결 건을 우선순위별로 정리하세요.',
    'id,room,item,channel,priority,state\n1,A01,light,email,low,open\n2,A01,light,chat,low,open\n3,B02,door,phone,high,open\n4,C01,light,chat,low,closed'],
  ['1007', '고객센터의 대기 시간을 줄여라', '고객센터 운영팀장', 'calls', '시간대별 평균 대기 시간과 상담사 한 명당 문의 수를 비교해서 인력 배치를 제안하세요.',
    'hour,count,average_wait_seconds,agents\n09,42,90,4\n10,51,115,4\n11,52,105,4\n12,48,315,2\n13,50,110,4'],
  ['1008', '진료 예약 정리하기', '동물병원', 'reservations', '같은 담당자의 확정 예약 중 겹치는 쌍을 찾아 조정하세요. 종료 시각과 시작 시각이 같으면 허용합니다.',
    'id,vet,start,end,status\nR1,A,09:00,09:30,confirmed\nR2,A,09:15,09:45,confirmed\nR3,B,09:10,09:40,confirmed\nR4,A,09:45,10:00,confirmed\nR5,A,09:20,09:40,canceled'],
  ['1009', '공연 환불 문의 줄이기', '공연 기획팀', 'inquiries', '공연 7일 전까지 전액, 1~6일 전에는 70%, 당일은 환불 불가입니다. 취소된 공연은 전액 환불합니다. 사례별 안내와 FAQ를 작성하세요.',
    'id,days_before,price,show_canceled\nT01,7,50000,no\nT02,1,60000,no\nT03,0,45000,no\nT04,0,45000,yes'],
  ['1010', '봉사 시간 정확히 세기', '봉사 단체', 'records', '중복 기록을 제외하고 개인별 인정 시간을 분 단위로 계산하세요. 중복된 구간은 한 번만 세고 휴식 시간은 제외합니다.',
    'member,start,end,kind\nA,09:00,12:00,work\nA,09:00,12:00,work\nA,10:30,10:45,break\nB,09:00,10:15,work\nB,10:00,11:00,work'],
]

export function problemFiles(id) {
  const row = tasks.find(task => task[0] === id)
  if (!row) throw Error('지원하지 않는 문제입니다.')
  const [, title, customer, data, question, csv] = row
  return {
    'README.md': [
      '# ' + id + ' · ' + title, '', '의뢰인 — ' + customer, '', question, '',
      '자료는 data/' + data + '.csv에 있습니다. 이 파일과 추가 조건은 팀 테스트용 예시입니다.',
      '터미널에서 node 또는 python3를 사용하세요. AI가 필요하면 codex를 실행하세요.',
      '검증한 결과와 근거를 solution.md에 저장하고 답안 복사로 Playground에 옮기세요.',
      '세션이 끝나면 컨테이너가 삭제됩니다. 필요한 파일은 미리 내려받으세요.', '',
    ].join('\n'),
    ['data/' + data + '.csv']: csv + '\n',
    'notes.md': '',
    'solution.md': '',
  }
}
