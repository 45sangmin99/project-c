import {
  games,
  matchTags,
  normalize,
  people,
  recommendations,
} from "./catalog.ts";
import { availability, type Plan } from "./plan.ts";
import { meetingIntent, meetingReply, type MeetingIntent } from "./meeting.ts";

export type ChatLine = { author: number; text: string; at: number };
export type Quote = { name: string; text: string };
export type Reply = {
  text: string;
  gameId?: number;
  schedule?: boolean;
  meeting?: MeetingIntent;
  fromModel?: boolean;
  truncated?: boolean;
};
export type Turn = { question: string; quote?: Quote; answer: Reply };
type Context = {
  ids: number[];
  plan: Plan;
  recent: ChatLine[];
  channel: string;
  quote?: Quote;
  lastGame?: number;
  meeting?: boolean;
};

type ModelContext = Pick<Reply, "gameId" | "schedule"> & { hint?: string };

// Only send non-personal facts needed for the associated game or schedule card.
export function modelContext(
  question: string,
  ctx: Context,
  local: Reply | null,
  shortcut: boolean,
): ModelContext | null {
  const q = normalize(question);
  if (local?.meeting) return null;
  if (ctx.quote || !local) return {};
  if (
    local.gameId &&
    (shortcut || /게임추천|겜추천|같이할게임|다른게임|게임골라/.test(q))
  ) {
    const game = games.find((g) => g.id === local.gameId)!;
    const tags = new Set(ctx.ids.flatMap((id) => matchTags(game, id)));
    return {
      gameId: game.id,
      hint:
        "게임 " +
        game.name +
        "\n인원 " +
        ctx.ids.length +
        "명\n취향 " +
        [...tags].join(" · ") +
        "\n게임 특징 " +
        game.hook +
        " " +
        game.pitch,
    };
  }
  if (
    local.schedule &&
    (shortcut || /일정|다들몇시|다들언제|가능한시간/.test(q))
  ) {
    return { schedule: true, hint: local.text };
  }
  // Keep explicit channel summaries on-device. A general request to summarize
  // an AI response or other text still goes to the model.
  if (
    !local.gameId &&
    !local.schedule &&
    (shortcut ||
      /(?:채팅|채널|대화|파티모집|잡담)(?:방|내용|내역|좀)*(?:요약|정리)|무슨얘기했|놓친대화/.test(
        q,
      ))
  ) {
    return null;
  }
  return {};
}

export function modelMessages(
  question: string,
  quote: Quote | undefined,
  turns: Turn[],
  context?: ModelContext,
) {
  function prompt(text: string, cited?: Quote, reference?: ModelContext) {
    if (cited && normalize(text) === "답장추천해줘") {
      return {
        role: "user",
        content: [
          "친구와 메신저로 대화 중이야. 친구의 마지막 말에 반응하는 내 다음 메시지를 써 줘.",
          "친구가 한 말을 반복하지 말고, 편한 반말로 짧은 답장 하나만 써. 이름이나 화자 표시 없이 답장 내용만 써.",
          "예시\n친구가 보낸 말: 나 도착했어\n내 답장: 오 벌써? 나도 금방 갈게 ㅋㅋ",
          "친구가 보낸 말: " + JSON.stringify(cited.text) + "\n내 답장:",
        ].join("\n\n"),
      };
    }
    const content = [
      cited && "인용한 메시지 " + JSON.stringify(cited),
      reference?.hint && "앱 참고 정보 " + JSON.stringify(reference.hint),
      text,
      reference?.gameId &&
        "주어진 게임 이름을 그대로 쓰고 그 게임 하나만 추천해 줘. 같이 하면 왜 재밌는지 두 문장으로 말해 줘.",
      reference?.schedule &&
        "주어진 인원과 시간을 바탕으로 모일 수 있는 시간을 한 문장으로 바로 알려 줘.",
    ]
      .filter(Boolean)
      .join("\n\n");
    return { role: "user", content };
  }
  // A local channel summary may contain other people's messages. Keep it local.
  return [
    ...turns
      .filter((turn) => turn.answer.fromModel)
      .slice(-5)
      .flatMap((turn) => [
        prompt(turn.question, turn.quote),
        { role: "assistant", content: turn.answer.text.slice(0, 4096) },
      ]),
    prompt(question, quote, context),
  ];
}

// Old generated chat summaries stored a speaker name in each quoted line.
// Resolve those labels for display without modifying anyone's saved messages.
const previousSpeakers = [
  "민준",
  "지우",
  "도현",
  "서연",
  "하루",
  "윤슬",
  "준영",
  "수아",
  "지훈",
  "연우",
  "현우",
  "정민",
  "겨울",
  "유나",
  "재현",
  "지민",
];
export function displaySummaryNames(text: string) {
  if (!text.includes("에서 최근에 나온 얘기예요.\n\n")) return text;
  return text.replace(/^([가-힣]+) · /gm, (label, oldName) => {
    const person = people[previousSpeakers.indexOf(oldName)];
    return person ? person.name + " · " : label;
  });
}

function excerpt(lines: ChatLine[]) {
  // Keep the latest decision, the proposal and any explicit time in chronological order.
  const important = lines.filter((m) =>
    /\d+\s*시|\d+:\d\d|약속|모집|가능|어때|할 사람|게임방/.test(m.text),
  );
  const picks = new Set([...important.slice(-2), ...lines.slice(-1)]);
  return (picks.size < 2 ? lines.slice(-3) : lines.filter((m) => picks.has(m)))
    .map(
      (m) =>
        (m.author === 0 ? "나" : people[m.author].name) +
        " · " +
        m.text.slice(0, 110) +
        (m.text.length > 110 ? "…" : ""),
    )
    .join("\n");
}

export function localReply(question: string, ctx: Context): Reply | null {
  const q = normalize(question);
  const { ids, plan, lastGame, recent, channel, quote } = ctx;
  if (ctx.meeting && !quote) {
    const intent = meetingIntent(question);
    if (intent) return meetingReply(intent);
  }
  if (/요약|정리|무슨얘기|놓친/.test(q) && !quote) {
    if (!recent.length) return { text: channel + "에 아직 메시지가 없어요." };
    return {
      text: channel + "에서 최근에 나온 얘기예요.\n\n" + excerpt(recent),
    };
  }
  if (quote && /답장|답변|뭐라고|뭐라할/.test(q)) {
    const time = quote.text.match(
      /(?:오후\s*|저녁\s*|밤\s*)?\d{1,2}\s*시(?:\s*\d+분)?/,
    );
    if (/시간\s*(돼|되|있)|언제\s*(돼|되|가능)/.test(quote.text))
      return {
        text:
          "나는 오늘 " +
          availability(ids, plan.from).start +
          "시부터 가능해! 다들 어때?",
      };
    if (time)
      return { text: time[0] + "쯤 가능할 것 같아! 어디서 만나면 될까?" };
    if (/할 사람|같이|한 판|어때|모집|자리/.test(quote.text))
      return { text: "나도 같이 하고 싶어! 아직 자리 있어?" };
    if (/먹|저녁|점심|야식/.test(quote.text))
      return { text: "나도 아직 고민 중인데 ㅋㅋ 맛있는 거 추천해 줘!" };
    return { text: "오 그랬구나! 조금만 더 자세히 얘기해 줄래?" };
  }
  if (quote && /요약|정리/.test(q))
    return {
      text:
        quote.name +
        " · " +
        quote.text.slice(0, 110) +
        (quote.text.length > 110 ? "…" : ""),
    };
  if (/일정|몇시|언제|알림|다되는시간|가능한시간|시간맞|불러줘/.test(q)) {
    const { start, end, reminder } = availability(ids, plan.from);
    const game = games.find((g) => g.id === plan.gameId) ?? games[0];
    return {
      text:
        (ids.length > 1 ? "오늘 " + ids.length + "명 모두 " : "오늘 ") +
        start +
        ":00부터 " +
        end +
        ":00까지 비어 있어요. " +
        game.name +
        " 일정은 " +
        start +
        ":00에 시작해요." +
        (/알림|불러줘/.test(q)
          ? "\n" + reminder + " 알림은 일정 화면에서 설정할 수 있어요."
          : ""),
      schedule: true,
    };
  }
  const ranked = recommendations(ids);
  const matches = recommendations(ids, q);
  const again = /다른거|다른게임|한개더|다음추천|또추천/.test(q);
  if (
    again ||
    /게임추천|추천해|뭐할|뭐하지|뭐할까|뭐해볼|같이할|겜추천|무슨게임/.test(
      q,
    ) ||
    matches.length
  ) {
    const game = again
      ? ranked[(ranked.findIndex((g) => g.id === lastGame) + 1) % ranked.length]
      : (matches[0] ?? ranked[0]);
    const tags = [...new Set(ids.flatMap((id) => matchTags(game, id)))].slice(
      0,
      2,
    );
    return {
      gameId: game.id,
      text:
        (tags.length
          ? tags.join(" · ") + " 취향에 맞는 " + game.name + " 어때요? "
          : game.name + " 어때요? ") + game.pitch,
    };
  }
  if (/^(안녕|반가워|하이|ㅎㅇ|안녕하세요)[!.?~]*$/.test(q))
    return {
      text:
        "안녕하세요! " +
        channel +
        "에서 놓친 이야기나 오늘 게임 일정을 물어보세요.",
    };
  return null;
}
