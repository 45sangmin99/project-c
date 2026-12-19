export type Room = {
  id: string;
  name: string;
  art: number;
  members: number[];
  voice: number[];
};
const names = [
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
const profiles = [
  {
    name: "민준",
    game: "휴먼 폴 플랫",
    hours: 12,
    tags: ["물리", "퍼즐", "파티"],
  },
  {
    name: "지우",
    game: "체인드 투게더",
    hours: 16,
    tags: ["등반", "물리", "도전"],
  },
  {
    name: "도현",
    game: "리스크 오브 레인 2",
    hours: 9,
    tags: ["액션", "탐험", "슈팅"],
  },
  {
    name: "서연",
    game: "그라운디드",
    hours: 21,
    tags: ["생존", "탐험", "건설"],
  },
];
export const people = names.map((name, id) => ({
  ...profiles[id % profiles.length],
  name,
  id,
}));
const base: [string, number, number[], number][] = [
  ["오늘도 한 판", 0, [1, 2, 3, 4, 7], 3],
  ["레코드 클럽", 3, [9, 10, 2, 5], 2],
  ["정글 탐험대", 4, [6, 5, 3, 1, 7, 8], 1],
  ["맛집 지도", 8, [3, 5, 7, 9], 0],
  ["고양이 집사 모임", 1, [5, 6, 7], 0],
  ["주말 플레이리스트", 6, [3, 1, 5], 0],
  ["개발자 라운지", 7, [8, 2], 0],
  ["냥이 사진관", 11, [7], 0],
  ["별 보러 가자", 9, [5, 9], 0],
  ["금요 게임 나이트", 10, [7, 2, 9], 1],
  ["새벽 두 시", 2, [8, 3, 4, 1, 5, 6, 9], 0],
  ["야식 원정대", 5, [4, 8], 1],
];
export const rooms: Room[] = base.map(([name, art, members, count], i) => ({
  id: "room-" + i,
  name,
  art,
  members,
  voice: members.slice(0, count),
}));
export const activity = [
  { room: 2, uid: 6, game: "Stardew Valley" },
  { room: 9, uid: 7, game: "PUBG" },
  { room: 10, uid: 8, game: "발로란트" },
  { room: 11, uid: 4, game: "리그 오브 레전드" },
  { room: 0, uid: 1, game: "PEAK" },
  { room: 1, uid: 10, game: "DJMAX" },
  { room: 6, uid: 2, game: "Deep Rock Galactic" },
  { room: 8, uid: 9, game: "ASTRONEER" },
];
export const presence = (id: number) =>
  id >= 13
    ? "오프라인"
    : id >= 11
      ? "자리 비움"
      : rooms.some((r) => r.voice.includes(id))
        ? "음성 대화 중"
        : id === 5
          ? "음악 감상 중"
          : "온라인";
export const games = [
  {
    id: 3527290,
    name: "PEAK",
    tags: ["등반", "탐험", "물리", "도전"],
    keywords: "피크 산 등산 클라이밍 웃긴",
    hook: "호흡이 중요해요.",
    pitch: "이번엔 서로 손을 잡아 주며 산 정상까지 올라가 볼까요?",
  },
  {
    id: 648800,
    name: "Raft",
    tags: ["생존", "건설", "탐험"],
    keywords: "래프트 바다 뗏목 건축 제작",
    hook: "함께 거점을 키우는 재미가 있어요.",
    pitch: "한 명은 바다에서 자원을 모으고, 한 명은 뗏목을 넓혀 보세요.",
  },
  {
    id: 548430,
    name: "Deep Rock Galactic",
    tags: ["슈팅", "액션", "탐험"],
    keywords: "딥락갤럭틱 총 fps 전투 광산",
    hook: "몰려오는 적을 함께 막아내요.",
    pitch: "각자 다른 장비를 들고 외계 동굴에서 광물을 캐 보세요.",
  },
  {
    id: 728880,
    name: "Overcooked! 2",
    tags: ["요리", "파티", "도전"],
    keywords: "오버쿡드 음식 웃긴 가벼운 캐주얼",
    hook: "손발이 꼬여도 웃음이 나요.",
    pitch: "재료 손질부터 설거지까지 나눠 맡고 주문을 맞춰 보세요.",
  },
  {
    id: 361420,
    name: "ASTRONEER",
    tags: ["탐험", "건설", "우주"],
    keywords: "아스트로니어 행성 힐링 건축 편안한",
    hook: "자원을 모아 기지를 키워요.",
    pitch: "이번에는 낯선 행성에 우리만의 우주 기지를 지어 볼까요?",
  },
];
export type Game = (typeof games)[number];
export function matchTags(g: Game, id: number) {
  return people[id].tags.filter((t) => g.tags.includes(t));
}
export const normalize = (q: string) =>
  q.trim().toLowerCase().replace(/\s+/g, "");
export function recommendations(ids: number[], q = "") {
  const query = normalize(q);
  const score = (game: Game) =>
    ids.reduce((n, id) => n + matchTags(game, id).length, 0);
  return games
    .filter(
      (g) =>
        !query ||
        [...g.tags, ...g.keywords.split(" "), g.name].some((k) =>
          query.includes(normalize(k)),
        ),
    )
    .sort((a, b) => score(b) - score(a));
}
