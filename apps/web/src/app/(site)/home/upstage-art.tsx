import styles from './hiring-board.module.css';

export function UpstageArt() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 500 320"
      className={styles.poster}
      stroke="currentColor"
      strokeWidth="4"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <ellipse
        cx="250"
        cy="288"
        rx="175"
        ry="13"
        stroke="none"
        fill="#0c0b33"
        opacity=".36"
      />
      <g transform="rotate(-4 250 160)">
        {/* Monitor and stand */}
        <path fill="#938aff" d="M203 218h95l10 52 37 8v9H153v-9l40-8Z" />
        <path fill="#dddafe" d="M198 228h83l9 42h-99Z" />
        <path fill="white" d="M191 269h106l48 9H153Z" />
        <rect x="107" y="45" width="306" height="195" rx="28" fill="#8275fa" />
        <rect x="89" y="39" width="306" height="201" rx="28" fill="#dedcff" />
        <path
          d="M104 75q0-22 23-22h237"
          stroke="white"
          strokeWidth="7"
          fill="none"
        />
        <rect x="112" y="64" width="260" height="148" rx="15" fill="#5d52de" />
        <path
          d="M114 143l80-77h42L114 184zm0-31 48-46h14l-62 59z"
          fill="#887cff"
          stroke="none"
        />
        <path d="M131 79h219" stroke="#a89bff" strokeWidth="3" />
        <path d="M121 226h32m9 0h5" strokeWidth="5" />
        <rect
          x="342"
          y="221"
          width="22"
          height="9"
          rx="4"
          fill="#c7ff87"
          strokeWidth="3"
        />
        {/* Cat leaning over the bottom bezel */}
        <path
          fill="#14132b"
          d="M166 211Q148 191 160 153L174 98Q177 89 186 96L221 122Q247 116 270 124L313 95Q321 90 322 102L331 156Q342 193 322 211Z"
        />
        <g fill="white" stroke="none">
          <ellipse cx="208" cy="165" rx="22" ry="27" />
          <ellipse cx="274" cy="165" rx="22" ry="27" />
        </g>
        <g fill="#14132b" stroke="none">
          <ellipse cx="216" cy="161" rx="11" ry="16" />
          <ellipse cx="282" cy="161" rx="11" ry="16" />
        </g>
        <path
          stroke="#e4e0ff"
          strokeWidth="3.5"
          fill="none"
          d="M231 188q5 8 11 0 6 8 11 0m-78-8-38-9m38 19-34 6m170-17 38-9m-38 19 34 6"
        />
        {[177, 274].map((x) => (
          <g key={x} transform={`translate(${x} 201)`}>
            <rect
              width="44"
              height="26"
              rx="13"
              fill="#15142d"
              stroke="#dedcff"
              strokeWidth="3"
            />
            <path d="M15 24v-6m13 6v-6" stroke="#7772ad" strokeWidth="2.5" />
          </g>
        ))}
      </g>
      {/* Code bubble and pointer */}
      <g transform="translate(324 14) rotate(9)">
        <path
          fill="#c9ff87"
          d="M17 0h98q17 0 17 17v43q0 17-17 17H62L37 98l2-21H17Q0 77 0 60V17Q0 0 17 0Z"
        />
        <path
          d="M43 24 26 38l17 14m30-34L58 59m32-35 17 14-17 14"
          fill="none"
          strokeWidth="7"
        />
      </g>
      <path fill="#9185ff" d="M52 174l87 43-34 8 25 36-22 15-25-37-19 28Z" />
      <path fill="white" d="M45 165l87 43-34 8 25 36-22 15-25-37-19 28Z" />
      <path
        fill="white"
        stroke="none"
        d="M52 57Q55 85 78 88Q55 92 52 118Q49 92 26 88Q49 85 52 57M438 174q3 20 21 23-18 3-21 23-3-20-21-23 18-3 21-23"
      />
      <path d="M421 134h17m-8-9v18M78 34H65m6-7v14" stroke="#c9ff87" />
    </svg>
  );
}
