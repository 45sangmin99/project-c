// 홈 시안의 화면 공유 예시.
type UnitProps = {
  x: number;
  y: number;
  hp: number;
  color: string;
  moving?: boolean;
};
function Unit({ x, y, hp, color, moving }: UnitProps) {
  return (
    <g className={moving ? "screen-drift" : undefined}>
      <circle cx={x} cy={y} r="9" fill={color} />
      <rect x={x - 13} y={y - 19} width="26" height="4" fill="#0c0e12" />
      <rect x={x - 13} y={y - 19} width={hp} height="4" fill={color} />
    </g>
  );
}

const scenes = {
  moba: (
    <>
      <rect width="320" height="180" fill="#2c4436" />
      <path d="M-10 190 330-10" stroke="#75694e" strokeWidth="42" />
      <path d="M40-10 290 190" stroke="#35606b" strokeWidth="26" />
      <g fill="#1d3026">
        <circle cx="36" cy="46" r="26" />
        <circle cx="70" cy="24" r="19" />
        <circle cx="262" cy="84" r="20" />
        <circle cx="292" cy="116" r="28" />
        <circle cx="122" cy="168" r="22" />
      </g>
      <Unit x={128} y={104} color="#6db3e8" hp={22} moving />
      <Unit x={102} y={126} color="#6db3e8" hp={14} />
      <Unit x={196} y={66} color="#e0705f" hp={18} moving />
      <Unit x={222} y={48} color="#e0705f" hp={25} />
      <rect x="92" y="158" width="130" height="22" fill="#12161b" />
      <g fill="#54708a">
        {Array.from({ length: 4 }, (_, i) => (
          <rect key={i} x={100 + i * 20} y="162" width="15" height="14" />
        ))}
      </g>
      <rect x="270" y="130" width="50" height="50" fill="#12161b" />
      <path d="M272 178 318 132" stroke="#75694e" strokeWidth="4" />
      <circle cx="290" cy="160" r="3" fill="#6db3e8" />
      <circle cx="302" cy="147" r="3" fill="#e0705f" />
    </>
  ),
  fps: (
    <>
      <rect width="320" height="180" fill="#8ba3b1" />
      <path d="M0 102H320V180H0Z" fill="#8d8168" />
      <path d="M0 20 96 58V118L0 152Z" fill="#b39c76" />
      <path d="M320 8 226 54V118L320 156Z" fill="#9c8562" />
      <rect x="132" y="66" width="56" height="44" fill="#6d6250" />
      <g className="screen-drift">
        <circle cx="156" cy="84" r="4" fill="#3a2f2b" />
        <rect x="151" y="88" width="10" height="18" fill="#3a2f2b" />
      </g>
      <path d="M188 180 214 126 230 130 244 180Z" fill="#262a30" />
      <path
        d="M160 82V76M160 98v6M152 90h-6M168 90h6"
        stroke="#e9ffe8"
        strokeWidth="2"
      />
      <rect x="10" y="160" width="60" height="10" fill="#14181dcc" />
      <rect x="10" y="160" width="43" height="10" fill="#dfe6ea" />
      <rect x="262" y="156" width="46" height="16" fill="#14181dcc" />
    </>
  ),
  craft: (
    <>
      <rect width="320" height="180" fill="#8fb6cf" />
      <path d="M0 110H60V92H120V110H210V84H270V104H320V180H0Z" fill="#5f8a4c" />
      <path d="M0 132H320V180H0Z" fill="#7a5d41" />
      <rect x="126" y="62" width="66" height="54" fill="#a98557" />
      <path d="M114 62H204V50H192V38H126V50H114Z" fill="#6f4632" />
      <rect x="152" y="88" width="16" height="28" fill="#4c3325" />
      <rect x="134" y="74" width="12" height="12" fill="#cfe3ea" />
      <rect x="174" y="74" width="12" height="12" fill="#cfe3ea" />
      <rect x="238" y="40" width="12" height="44" fill="#6b4a32" />
      <rect x="222" y="18" width="44" height="32" fill="#467239" />
      <g fill="#14181dcc">
        {Array.from({ length: 6 }, (_, i) => (
          <rect key={i} x={100 + i * 20} y="158" width="18" height="18" />
        ))}
      </g>
    </>
  ),
  trip: (
    <>
      <rect width="320" height="180" fill="#a0dcec" />
      <path
        d="M-8 74 16 62 34 64 58 52 73 55 95 46 132 48 150 39 184 42 216 56 239 70 253 83 266 126 243 155 187 190H-8Z"
        fill="#c3eee8"
      />
      <path
        d="M-8 96 12 81 36 78 56 66 79 68 99 58 123 64 160 51 177 55 184 63 196 60 226 76 236 91 242 114 250 121 223 151 170 186H-8Z"
        fill="#f6f3dd"
        stroke="#fff"
        strokeWidth="3"
      />
      <path
        d="M-5 163 29 129 65 116 90 98 113 102 135 88 178 89 194 111 177 143 144 162 116 185H-5Z"
        fill="#d1e9b1"
      />
      <path
        d="M18 185 47 153 84 143 107 117 144 113 160 132 130 155 96 171 90 185Z"
        fill="#b7da9d"
      />
      <path
        d="M267 77 277 69 291 78 288 97 282 105 270 103 261 91Z"
        fill="#c8e9a5"
        stroke="#fff"
        strokeWidth="3"
      />
      <g fill="none" stroke="#fff" strokeWidth="3.5" strokeLinejoin="round">
        <path d="M-5 106 56 82 92 76 146 65 195 78 225 98 230 122 169 162 156 185" />
        <path d="M37 185 68 138 56 82M68 138 120 139 146 65M120 139 187 118 230 122" />
      </g>
      <path
        d="M56 82Q100 67 146 65T230 122Q256 124 276 88"
        fill="none"
        stroke="#507748"
        strokeWidth="3.5"
        strokeDasharray="4 6"
        strokeLinecap="round"
      />
      {[
        { x: 56, y: 82, label: "제주공항" },
        { x: 146, y: 65, label: "함덕" },
        { x: 276, y: 88, label: "우도" },
      ].map(({ x, y, label }) => (
        <g key={label} transform={`translate(${x} ${y})`}>
          <circle r="6" fill="#304e39" stroke="white" strokeWidth="3" />
          <text
            y="25"
            textAnchor="middle"
            fontSize="14"
            fontWeight="740"
            fill="#203432"
            stroke="#fff"
            strokeWidth="4"
            paintOrder="stroke"
            strokeLinejoin="round"
          >
            {label}
          </text>
        </g>
      ))}
    </>
  ),
};

export type Scene = keyof typeof scenes;

export function RoomScene({ scene }: { scene: Scene }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 320 180"
      preserveAspectRatio="xMidYMid slice"
    >
      {scenes[scene]}
    </svg>
  );
}
