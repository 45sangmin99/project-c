// Demo details supplement each friend's most-played game from the catalog.
type Work = {
  fields: string[];
  style: string;
  tools: [string, string][];
};

const illustration: Work = {
  fields: ["그림", "캐릭터", "일러스트"],
  style: "작은 스케치부터 시작해 여러 색을 시험해요.",
  tools: [
    ["Procreate", "아이디어 스케치"],
    ["CLIP STUDIO PAINT", "선화와 채색"],
    ["Photoshop", "색감 보정"],
  ],
};
const music: Work = {
  fields: ["음악", "작곡", "편곡"],
  style: "드럼 루프를 먼저 만들고 멜로디를 쌓아요.",
  tools: [
    ["Ableton Live", "작곡과 편곡"],
    ["Serum", "신스 사운드"],
    ["MIDI 키보드", "멜로디 녹음"],
  ],
};
const development: Work = {
  fields: ["개발", "웹", "프론트엔드"],
  style: "작게 구현해 직접 써 보고 다듬는 편이에요.",
  tools: [
    ["VS Code", "코드 작성"],
    ["React", "화면 개발"],
    ["GitHub", "코드 리뷰"],
  ],
};
const design: Work = {
  fields: ["디자인", "UI·UX", "그래픽"],
  style: "화면을 직접 눌러 보면서 흐름을 점검해요.",
  tools: [
    ["Figma", "화면 설계"],
    ["Illustrator", "아이콘 제작"],
    ["Framer", "프로토타입"],
  ],
};
const video: Work = {
  fields: ["영상", "편집", "모션 그래픽"],
  style: "음악의 박자에 맞춰 장면을 연결해요.",
  tools: [
    ["Premiere Pro", "컷 편집"],
    ["After Effects", "모션 그래픽"],
    ["DaVinci Resolve", "색 보정"],
  ],
};
const modeling: Work = {
  fields: ["3D", "모델링", "배경 제작"],
  style: "공간의 실루엣을 잡고 조명을 조절해요.",
  tools: [
    ["Blender", "모델링"],
    ["Substance Painter", "재질 제작"],
    ["Unreal Engine", "장면 구성"],
  ],
};

type Details = {
  genres: string[];
  style: string;
  recent: [string, number][];
  work: Work;
};

export const friendDetails: Record<number, Details> = {
  1: {
    genres: ["플랫포머", "퍼즐", "파티"],
    style: "친구들과 몇 번을 떨어져도 끝까지 도전해요.",
    recent: [
      ["PEAK", 11],
      ["It Takes Two", 6],
    ],
    work: illustration,
  },
  2: {
    genres: ["슈팅", "로그라이크", "액션"],
    style: "앞장서서 길을 열고 팀원을 엄호해요.",
    recent: [
      ["Deep Rock Galactic", 7],
      ["Hades", 4],
    ],
    work: development,
  },
  3: {
    genres: ["생존", "샌드박스", "어드벤처"],
    style: "기지를 꾸미고 팀원들 장비를 챙겨요.",
    recent: [
      ["Raft", 14],
      ["ASTRONEER", 8],
    ],
    work: music,
  },
  4: {
    genres: ["파티", "전략", "퍼즐"],
    style: "친구들과 역할을 나눠 호흡 맞추는 걸 좋아해요.",
    recent: [
      ["리그 오브 레전드", 8],
      ["Overcooked! 2", 4],
    ],
    work: video,
  },
  5: {
    genres: ["퍼즐", "리듬", "플랫포머"],
    style: "어려운 구간을 반복해서 연습하는 편이에요.",
    recent: [
      ["DJMAX", 9],
      ["Celeste", 7],
    ],
    work: music,
  },
  6: {
    genres: ["로그라이크", "시뮬레이션", "RPG"],
    style: "새 캐릭터와 장비 조합을 자주 시험해요.",
    recent: [
      ["Stardew Valley", 6],
      ["Hades", 3],
    ],
    work: modeling,
  },
  7: {
    genres: ["생존", "배틀로얄", "슈팅"],
    style: "팀의 이동 경로를 정하고 적 위치를 공유해요.",
    recent: [
      ["PUBG", 15],
      ["Apex Legends", 6],
    ],
    work: design,
  },
  8: {
    genres: ["파티", "슈팅", "액션"],
    style: "승패보다 다 같이 웃을 때가 제일 좋아요.",
    recent: [
      ["발로란트", 10],
      ["Fall Guys", 5],
    ],
    work: development,
  },
  9: {
    genres: ["플랫포머", "탐험", "퍼즐"],
    style: "숨겨진 길과 수집품을 꼼꼼히 찾아요.",
    recent: [
      ["ASTRONEER", 13],
      ["PEAK", 5],
    ],
    work: illustration,
  },
  10: {
    genres: ["액션", "리듬", "로그라이크"],
    style: "어제보다 높은 점수를 목표로 짧게 집중해요.",
    recent: [
      ["DJMAX", 6],
      ["Dead Cells", 4],
    ],
    work: music,
  },
  11: {
    genres: ["생존", "건설", "시뮬레이션"],
    style: "시간을 들여 거대한 마을을 함께 만들어요.",
    recent: [
      ["Minecraft", 17],
      ["Raft", 9],
    ],
    work: modeling,
  },
  12: {
    genres: ["퍼즐", "파티", "어드벤처"],
    style: "처음 하는 친구에게 천천히 알려 주며 즐겨요.",
    recent: [
      ["Portal 2", 8],
      ["Unravel Two", 3],
    ],
    work: design,
  },
  13: {
    genres: ["플랫포머", "액션", "어드벤처"],
    style: "공략을 보기 전에 직접 답을 찾는 편이에요.",
    recent: [
      ["Hollow Knight", 9],
      ["Celeste", 6],
    ],
    work: video,
  },
  14: {
    genres: ["슈팅", "전략", "로그라이크"],
    style: "상황에 맞춰 장비를 바꾸며 팀을 지원해요.",
    recent: [
      ["Helldivers 2", 7],
      ["Deep Rock Galactic", 4],
    ],
    work: development,
  },
  15: {
    genres: ["생존", "탐험", "RPG"],
    style: "낯선 지역을 천천히 탐험하며 지도를 채워요.",
    recent: [
      ["Valheim", 12],
      ["Subnautica", 8],
    ],
    work: illustration,
  },
};
