import { z } from 'zod';

export const RESOURCES = [
  { name: '신고 기록', file: 'reports.csv' },
  { name: '계정 정보', file: 'users.csv' },
  { name: '전투 기록', file: 'combat.csv' },
  { name: '이동 기록', file: 'movement.csv' },
  { name: '거래 내역', file: 'trades.csv' },
  { name: '동부 광산 지도', file: 'world_map.json' },
  { name: '지도 좌표 규격', file: 'map_spec.md' },
  { name: '업데이트 이력', file: 'patch_notes.md' },
];

export type Resource = { name: string; file: string; content: string };
export type Scenario = {
  resources: Resource[];
  accounts: ReturnType<typeof getAccounts>;
  template: string;
};

// All five tables are fixed, unquoted sample CSVs without embedded commas.
export function readTable(content: string): string[][] {
  return content
    .trim()
    .split(/\r?\n/)
    .map((row) => row.split(','));
}

export function getAccounts(resources: Resource[]) {
  function rows(file: string): Record<string, string>[] {
    const resource = resources.find((entry) => entry.file === file);
    if (!resource) {
      throw new Error(file + ' 자료가 없습니다.');
    }
    const [keys, ...records] = readTable(resource.content);
    return records.map((fields) => {
      if (fields.length !== keys.length) {
        throw new Error(file + ' 열 수가 맞지 않습니다.');
      }
      return Object.fromEntries(keys.map((key, index) => [key, fields[index]]));
    });
  }
  const reports = rows('reports.csv');
  const combat = rows('combat.csv');
  const trades = rows('trades.csv');
  const movement = rows('movement.csv');
  return rows('users.csv').map(({ user_id: id, name }) => {
    const latest = combat.filter((row) => row.user_id === id).at(-1);
    if (!latest) {
      throw new Error(id + ' 전투 기록이 없습니다.');
    }
    const count = z.coerce.number().int().nonnegative();
    const complaints = reports.filter((row) => row.user_id === id);
    const payments = trades.filter((row) => row.user_id === id);
    const positions = movement.filter((row) => row.user_id === id);
    return {
      id,
      name,
      count: complaints.length,
      unique: new Set(complaints.map((row) => row.from)).size,
      total: count.parse(latest.total_minutes),
      auto: count.parse(latest.auto_minutes),
      senders: new Set(
        payments
          .filter((row) => count.parse(row.age_days) <= 7)
          .map((row) => row.from),
      ).size,
      gold: payments.reduce((sum, row) => sum + count.parse(row.gold), 0),
      reports: complaints.map((row) => row.from + ' · ' + row.text),
      trades: payments.map(
        (row) =>
          row.from +
          ' · 가입 ' +
          row.age_days +
          '일 · ' +
          Number(row.gold).toLocaleString('ko-KR') +
          ' 골드',
      ),
      movement: positions.map(
        (row) => row.time.slice(11, 16) + ' · (' + row.x + ', ' + row.y + ')',
      ),
    };
  });
}

const optionsSchema = z.object({
  sort: z.enum(['reports', 'minutes', 'senders']),
  unique: z.boolean(),
  manual: z.boolean(),
});
const DEFAULTS: z.infer<typeof optionsSchema> = {
  sort: 'reports',
  unique: false,
  manual: false,
};
const SETTINGS = /^[ \t]*const options = (\{.*\});$/m;

type Request = {
  question: string;
  attachment?: string;
  source: string;
  scenario: Scenario;
};
type Reply = { text: string; source?: string };
export function respondToRequest({
  question,
  source,
  attachment,
  scenario,
}: Request): Reply {
  const prompt = question.replace(/\s/g, '');
  const { accounts, template } = scenario;
  const account = accounts.find(
    (row) => prompt.includes(row.name) || prompt.toUpperCase().includes(row.id),
  );
  const data = attachment ?? '';
  if (
    /만들|만드|구현|제작|수정|바꿔|정렬|변경|개발|생성|추가해|제외해|빼줘|묶어|묶고.*볼수있게|세어줘.*순|보여주는|그려줘|구축|짜줘|코딩|웹앱.*해줘/.test(
      prompt,
    )
  ) {
    let options = DEFAULTS;
    if (source.trim()) {
      const settings = source.match(SETTINGS)?.[1];
      if (!settings) {
        return {
          text: '직접 작성한 코드의 설정을 확인할 수 없어 원본을 유지했어요. 개발 도구에서 수정하고 실행해 주세요.',
        };
      }
      try {
        options = optionsSchema.parse(JSON.parse(settings));
      } catch {
        return {
          text: '개발 도구에서 options 설정을 확인해 주세요. 작성한 내용은 그대로 두었어요.',
        };
      }
    }
    const sort =
      /(송금|거래|신규)[^.,?!]{0,12}(우선|정렬|순|기준|상단|위로|먼저)/.test(
        prompt,
      )
        ? 'senders'
        : /사냥시간순|사냥시간이긴/.test(prompt)
          ? 'minutes'
          : /신고.*순/.test(prompt)
            ? 'reports'
            : options.sort;
    const unique = /신고건수|중복포함/.test(prompt)
      ? false
      : /중복|한명|한번|고유|사람수|신고자수/.test(prompt) || options.unique;
    const manual = /전체사냥|자동.*포함/.test(prompt)
      ? false
      : /자동.*(제외|빼|차감)|수동사냥|직접사냥/.test(prompt) || options.manual;
    const next = optionsSchema.parse({ sort, unique, manual });
    const initial = template.replace(
      'const accounts = [];',
      () =>
        'const accounts = ' +
        JSON.stringify(accounts, null, 2).replaceAll('<', '\\u003c') +
        ';',
    );
    const result = (source.trim() ? source : initial).replace(
      SETTINGS,
      'const options = ' + JSON.stringify(next) + ';',
    );
    if (result === source) {
      return {
        text: '현재 조사 도구를 그대로 두었어요. 모의 에이전트는 신고 중복 처리, 자동 사냥 제외, 조사 순서 변경을 지원해요. 다른 변경은 개발 도구에서 할 수 있어요.',
      };
    }
    const label =
      sort === 'senders'
        ? '신규 송금자 수'
        : sort === 'minutes'
          ? '사냥 시간'
          : unique
            ? '신고자 수'
            : '신고 건수';
    return {
      source: result,
      text:
        '조사 목록을 ' +
        label +
        ' 순으로 정리했어요. ' +
        (unique ? '신고자는 한 번씩만 세었어요. ' : '') +
        (manual ? '공식 자동 사냥은 제외했어요. ' : '') +
        '계정을 선택해 기록을 비교하고 검토 메모를 남겨 보세요.',
    };
  }
  if (/거래|송금|골드|trades/.test(prompt + data)) {
    const row =
      account ?? [...accounts].sort((a, b) => b.senders - a.senders)[0];
    return {
      text:
        row.name +
        '의 거래 내역은 ' +
        row.trades.length +
        '건, 총 ' +
        row.gold.toLocaleString('ko-KR') +
        ' 골드예요. 가입 7일 이내 송금자는 ' +
        row.senders +
        '명이에요. 거래 목적은 기록만으로 알 수 없어요.',
    };
  }
  const row = account ?? [...accounts].sort((a, b) => b.count - a.count)[0];
  if (/사냥|전투|combat/.test(prompt + data)) {
    return {
      text:
        row.name +
        '의 최근 24시간 사냥 기록은 ' +
        row.total +
        '분이에요. 공식 자동 사냥 ' +
        row.auto +
        '분을 제외하면 ' +
        (row.total - row.auto) +
        '분이에요.',
    };
  }
  if (/이동|좌표|자리|movement/.test(prompt + data)) {
    return {
      text:
        row.name +
        '의 마지막 위치 표본이에요.\n' +
        row.movement.slice(-5).join('\n') +
        '\n2분 간격이라 그사이의 움직임은 알 수 없어요.',
    };
  }
  if (/신고|몇명|reports/.test(prompt + data)) {
    return {
      text:
        row.name +
        '의 신고 ' +
        row.count +
        '건에서 서로 다른 신고자 ID는 ' +
        row.unique +
        '개예요.' +
        (row.count > row.unique
          ? ' 같은 사람이 여러 번 신고한 경우가 있어요.'
          : ''),
    };
  }
  if (attachment) {
    const resource = scenario.resources.find(
      (entry) => entry.file === attachment,
    );
    if (resource) {
      return {
        text:
          resource.name +
          '에서 확인한 내용이에요.\n' +
          resource.content.slice(0, 350),
      };
    }
  }
  if (/분석|요약|정리|비교/.test(prompt) || account) {
    return {
      text:
        (account ? [account] : accounts)
          .map(
            (item) =>
              item.name +
              ' · 신고 ' +
              item.count +
              '건 / 신고자 ' +
              item.unique +
              '명 / 신규 송금자 ' +
              item.senders +
              '명',
          )
          .join('\n') + '\n신규 송금자는 가입한 지 7일 이내인 계정이에요.',
    };
  }
  return {
    text: '계정 이름과 함께 신고, 사냥 시간, 이동 경로나 거래 내역을 물어보세요. “계정별 신고 조사 도구를 만들어 줘”라고 요청하면 실행 가능한 웹앱을 만들 수 있어요.',
  };
}
