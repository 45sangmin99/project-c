import { useId } from 'react';
export function Wallpaper() {
  return (
    <svg
      width="100%"
      height="100%"
      viewBox="0 0 1440 920"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sky" x1="0" x2="1" y2=".3">
          <stop stopColor="#192c97" />
          <stop offset=".47" stopColor="#1668e5" />
          <stop offset=".8" stopColor="#73caff" />
          <stop offset="1" stopColor="#ac9cff" />
        </linearGradient>
        <linearGradient id="crest" x1="0" y1=".8" x2=".84" y2=".24">
          <stop stopColor="#3118aa" />
          <stop offset=".37" stopColor="#1028a8" />
          <stop offset=".7" stopColor="#5044e4" />
          <stop offset="1" stopColor="#8688ff" />
        </linearGradient>
        <linearGradient id="aqua" x1="0" y1=".2" x2=".85" y2=".8">
          <stop stopColor="#2692fe" />
          <stop offset=".45" stopColor="#44b5ff" />
          <stop offset=".79" stopColor="#a2efff" />
          <stop offset="1" stopColor="#64a4ff" />
        </linearGradient>
        <linearGradient id="wave" x1=".1" y1="0" x2=".9" y2=".95">
          <stop stopColor="#10288f" />
          <stop offset=".45" stopColor="#1b2dc7" />
          <stop offset=".74" stopColor="#164ee2" />
          <stop offset="1" stopColor="#329bff" />
        </linearGradient>
        <linearGradient id="front" x1=".2" y1="0" x2=".85" y2=".8">
          <stop stopColor="#6751ef" />
          <stop offset=".55" stopColor="#2924ab" />
          <stop offset="1" stopColor="#25148a" />
        </linearGradient>
        <radialGradient id="glow">
          <stop stopColor="#feb1df" />
          <stop offset="1" stopColor="#aaaaff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path fill="url(#sky)" d="M0 0H1440V920H0Z" />
      <ellipse fill="url(#glow)" cx="1250" cy="35" rx="535" ry="370" />
      <path
        fill="url(#crest)"
        d="M0 206C362 105 674 592 1024 303S1360 11 1440 50V920H0Z"
      />
      <path
        fill="url(#wave)"
        d="M0 286C323 93 889 1035 1300 358Q1380 220 1440 186V920H0Z"
      />
      <path
        fill="url(#aqua)"
        d="M0 496C268 499 422 878 734 842C991 812 1053 622 1247 566Q1385 525 1440 424V920H0Z"
      />
      <path
        fill="url(#wave)"
        d="M0 751C284 634 434 1008 823 846C1078 740 1173 760 1440 569V920H0Z"
      />
      <path
        fill="url(#front)"
        d="M0 803Q144 738 274 824T510 928H0ZM852 920C1024 871 1161 701 1440 737V920Z"
      />
    </svg>
  );
}
export function FolderArt() {
  const id = useId();
  return (
    <svg viewBox="0 0 90 72" width="80" aria-hidden="true">
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stopColor="#9de6ff" />
          <stop offset=".42" stopColor="#63c5fa" />
          <stop offset="1" stopColor="#40a8ee" />
        </linearGradient>
      </defs>
      <path
        fill="#4eb8f2"
        stroke="#a9ebff"
        d="M3 60V11Q3 5 9 5H30C35 5 37 13 44 13H81Q87 13 87 19V60Z"
      />
      <rect fill="#e6f8ff" x="6" y="18" width="78" height="37" rx="4" />
      <rect
        x="2"
        y="21"
        width="86"
        height="45"
        rx="6"
        fill={'url(#' + id + ')'}
        stroke="#b6edff"
      />
    </svg>
  );
}
export function Avatar({ me = false }: { me?: boolean }) {
  return (
    <svg width="36" height="36" viewBox="0 0 50 50" aria-hidden="true">
      <rect width="50" height="50" rx="10" fill={me ? '#afcafb' : '#96e0d5'} />
      {!me && (
        <path
          d="M6 38Q7 34 8 22C8 -1 42 -1 42 22Q42 33 45 38Q25 46 6 38"
          fill="#322438"
        />
      )}
      <path
        d="M6 51Q8 38 25 38Q42 38 44 51"
        fill={me ? '#3755ae' : '#fff9ec'}
      />
      <rect x="21" y="32" width="8" height="10" rx="4" fill="#efad88" />
      <path
        d="M12 20Q11 8 25 8Q39 8 38 20L39 24Q43 24 40 29L37 30Q34 38 25 38Q16 38 13 30Q8 29 10 24H12Z"
        fill="#ffcea7"
      />
      <path
        d={
          me
            ? 'M12 25Q4 12 15 8Q15 3 25 5Q31 1 38 9Q45 11 38 26Q36 19 32 16Q27 22 24 17Q20 21 14 20Z'
            : 'M11 26Q6 4 25 4Q42 4 39 26Q30 22 26 13Q22 20 11 23'
        }
        fill={me ? '#262339' : '#322438'}
      />
      <g fill="#372236">
        <ellipse cx="19.5" cy="25" rx="1.25" ry="1.9" />
        <ellipse cx="30.5" cy="25" rx="1.25" ry="1.9" />
      </g>
      <path
        d="M22 30Q25 33 28 30"
        fill="none"
        stroke="#a65346"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      {me && (
        <g fill="none" stroke="#35354c" strokeWidth="1.3">
          <circle cx="19" cy="25" r="4.9" />
          <circle cx="31" cy="25" r="4.9" />
          <path d="M24 25h2" />
        </g>
      )}
    </svg>
  );
}
export function SlackMark() {
  return (
    <svg viewBox="0 0 52 52" width="78%" aria-hidden="true">
      {['#39c5f0', '#2eb67d', '#ecb22e', '#e01e5a'].map((color, i) => (
        <g key={color} fill={color} transform={'rotate(' + i * 90 + ' 26 26)'}>
          <rect x="2" y="14" width="22" height="10" rx="5" />
          <path d="M24 12H19A5 5 0 1 1 24 7Z" />
        </g>
      ))}
    </svg>
  );
}
export function FinderMark() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <path fill="#f8fcff" d="M34 0H64V64H41Q33 54 33 37H23Q25 18 34 0" />
      <path
        d="M16 16v7M48 16v7M10 41Q29 55 54 40"
        stroke="#163052"
        fill="none"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
    </svg>
  );
}
