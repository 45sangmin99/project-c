const builds = [
  { cpu: "i5-12600K", gpu: "RTX 3060", ram: 32, free: 182 },
  { cpu: "i5-11600K", gpu: "RTX 2060", ram: 16, free: 74 },
  { cpu: "i5-9600K", gpu: "GTX 1060", ram: 8, free: 38 },
  { cpu: "i5-13600K", gpu: "RTX 4060", ram: 16, free: 126 },
];

// Steam Windows requirements, using the Intel/NVIDIA options. null means not specified.
type Pair = [number, number | null];
type Requirements = {
  cpu: [string, string];
  gpu: [string, string];
  ram: Pair;
  free: Pair;
  os: [string, string];
  dx: Pair;
  minimumOnly?: { gpu: string[] };
};
export const requirements: Record<number, Requirements> = {
  3527290: {
    cpu: ["i5 2.5 GHz", "i5 3.0 GHz"],
    gpu: ["GTX 1060", "RTX 2060"],
    ram: [8, 16],
    free: [16, 16],
    os: ["Win 10", "Win 11"],
    dx: [12, 12],
    minimumOnly: { gpu: ["GTX 1060"] },
  },
  648800: {
    cpu: ["i5 2.6 GHz", "i5-6600"],
    gpu: ["GTX 700 시리즈", "GTX 1050 시리즈"],
    ram: [6, 8],
    free: [10, 10],
    os: ["Win 7 이상", "Win 7 이상"],
    dx: [11, 11],
  },
  548430: {
    cpu: ["i5 3세대", "i5 7세대"],
    gpu: ["GTX 660", "GTX 970"],
    ram: [6, 8],
    free: [3, 3],
    os: ["Win 7", "Win 10"],
    dx: [11, 11],
  },
  728880: {
    cpu: ["i3-2100", "i5-650"],
    gpu: ["GTX 630", "GTX 650"],
    ram: [4, null],
    free: [3, null],
    os: ["Win 7", "Win 7"],
    dx: [11, null],
  },
  361420: {
    cpu: ["2코어 2 GHz", "4코어 3 GHz"],
    gpu: ["외장 1 GB", "외장 2 GB"],
    ram: [4, 8],
    free: [2, 4],
    os: ["Win 10", "Win 11"],
    dx: [11, 11],
  },
};
export const dimensions = {
  cpu: "CPU",
  gpu: "그래픽카드",
  ram: "메모리",
  free: "여유 공간",
  os: "운영체제",
  dx: "DirectX",
};
export type Field = keyof typeof dimensions;
export const fields = Object.keys(dimensions) as Field[];
export function compare(id: number, gameId: number) {
  const pc = { ...builds[id % builds.length], os: "Win 11", dx: 12 };
  const req = requirements[gameId];
  const gaps: Field[] = [],
    below: Field[] = [];
  for (const k of fields) {
    const [min, rec] = req[k],
      v = pc[k];
    if (typeof v === "number" && typeof min === "number") {
      if (v < min) below.push(k);
      else if (typeof rec === "number" && v < rec) gaps.push(k);
    } else if (k === "gpu" && req.minimumOnly?.gpu.includes(pc.gpu))
      gaps.push(k);
  }
  return {
    id,
    pc,
    gaps,
    below,
    level: below.length ? "최소 미달" : gaps.length ? "최소 충족" : "권장 충족",
  };
}
