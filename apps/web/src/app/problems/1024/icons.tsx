import {
  Mail,
  Folder,
  Settings,
  Globe,
  Table2,
  Notebook,
  SquareTerminal,
} from 'lucide-react';
import { useId } from 'react';
import type { ReactNode } from 'react';

export const APPS = {
  files: 'Finder',
  brief: 'Mail',
  chat: 'Slack',
  agent: 'Codex',
  claude: 'Claude',
  browser: 'Safari',
  sheet: '스프레드시트',
  notes: '메모',
  code: '개발 도구',
  settings: '작업 환경 설정',
} as const;
export type AppId = keyof typeof APPS;
export type AssistantId = 'agent' | 'claude';
export const DOCK = [
  'files',
  'brief',
  'chat',
  'agent',
  'claude',
  'browser',
  'sheet',
  'notes',
  'code',
] as const;
export type DockId = (typeof DOCK)[number];
export const ALL_APPS = [...DOCK, 'settings'] as const;

const CLOUD =
  'M17 50C8 50 4 43 6 36Q3 28 11 22Q12 13 22 13Q31 3 42 12Q53 10 55 22Q63 28 58 37C60 47 51 54 42 51Q31 59 23 51Q20 52 17 50Z';
const PROMPT = 'M20 24l8 8-8 8m12 0h12';
function CodexMark({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      strokeLinejoin="round"
      strokeLinecap="round"
      strokeWidth="5"
      aria-hidden="true"
    >
      <path d={CLOUD} />
      <path d={PROMPT} />
    </svg>
  );
}

function ClaudeRays() {
  return Array.from({ length: 12 }, (_, index) => (
    <path
      key={index}
      transform={`rotate(${index * 30} 32 32)`}
      d={
        index % 3 === 0
          ? 'M29 32L28 7L34 6L35 32Z'
          : index % 3 === 1
            ? 'M28 32L31 8L36 9L35 32Z'
            : 'M29 32L30 5L34 6L35 32Z'
      }
    />
  ));
}
function ClaudeMark({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="currentColor"
      aria-hidden="true"
    >
      <ClaudeRays />
    </svg>
  );
}

function SlackMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      {['#36c5f0', '#2eb67d', '#ecb22e', '#e01e5a'].map((fill, index) => (
        <g key={fill} fill={fill} transform={`rotate(${90 * index} 32 32)`}>
          <rect x="5" y="19" width="26" height="12" rx="6" />
          <path d="M25 17a6 6 0 1 1 6-6v6Z" />
        </g>
      ))}
    </svg>
  );
}
export const SYMBOLS = {
  files: Folder,
  brief: Mail,
  chat: SlackMark,
  agent: CodexMark,
  claude: ClaudeMark,
  browser: Globe,
  sheet: Table2,
  notes: Notebook,
  code: SquareTerminal,
  settings: Settings,
};

export function AppleLogo() {
  return (
    <svg
      width="16"
      height="19"
      viewBox="0 0 16 19"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M8.1 4.55C7.88 2.42 9.87.36 12.02.18c.13 2.1-1.78 4.49-3.92 4.37Zm6.8 1.94c-2.59 1.71-2.49 5.5.57 6.91-.41 1.31-1.17 2.71-2.13 3.89-1.27 1.6-2 1.63-3.66.94-1.05-.44-2.05-.43-3.22.04-1.42.57-2.15.7-3.53-.99C1.27 15.22.27 12.49.31 10.16.33 7.12 2.22 4.82 5 4.76c1.27-.02 2.23.83 3.08.83.9 0 2.11-.93 3.62-.89 1.27.03 2.35.57 3.2 1.79Z" />
    </svg>
  );
}

const COLORS: Record<AppId, [string, string]> = {
  files: ['#5ec8ff', '#087bfb'],
  brief: ['#1668f9', '#32c8ff'],
  chat: ['#ffffff', '#f6f6f7'],
  agent: ['#fff', '#e9ebf1'],
  claude: ['#dd8062', '#cb6344'],
  browser: ['#fff', '#dadbe2'],
  sheet: ['#83ee55', '#06b944'],
  notes: ['#fff', '#f2f1f1'],
  code: ['#a2a5a9', '#585a61'],
  settings: ['#e7e8ec', '#a1a3ad'],
};

function FinderGlyph() {
  const face = useId();
  return (
    <>
      <defs>
        <linearGradient id={face} x2="0" y2="1">
          <stop stopColor="#fdfdff" />
          <stop offset="1" stopColor="#e2e5ec" />
        </linearGradient>
      </defs>
      <path
        d="M35 0Q24 16 23.2 35.2Q23 37 25 37H33Q32.9 53 38 64H64V0Z"
        fill="#0060bc"
        opacity=".3"
      />
      <path
        d="M36 0Q25.4 15 24.2 34.6Q24.1 36 25.6 36H34.3Q33.7 51 39.3 64H64V0Z"
        fill={'url(#' + face + ')'}
      />
      <path
        d="M15 17.6v6.1m32-6.1v6.1M10.6 40.2C21 49.3 42.8 49.3 53.4 40.2"
        stroke="#101321"
        strokeWidth="3.15"
        strokeLinecap="round"
        fill="none"
      />
    </>
  );
}

function MailGlyph() {
  return (
    <>
      <rect
        x="8"
        y="16.4"
        width="48"
        height="33"
        rx="4.6"
        fill="#0059ae"
        opacity=".15"
      />
      <rect x="8" y="15" width="48" height="33.3" rx="4.6" fill="#fff" />
      <path
        d="M8 19L28.4 35.5Q32 38.4 35.6 35.5L56 19V22L36.8 37.1Q32 41 27.2 37.1L8 22Z"
        fill="#dcf3fe"
      />
      <path
        d="M8 19L28.4 35.5Q32 38.4 35.6 35.5L56 19M8.6 46.5L25.2 33M55.4 46.5L38.8 33"
        strokeWidth="1.75"
        fill="none"
        stroke="#268ffa"
      />
    </>
  );
}

function SafariGlyph() {
  const blue = useId();
  return (
    <>
      <defs>
        <linearGradient id={blue} x2="0" y2="1">
          <stop stopColor="#29c9ff" />
          <stop offset="1" stopColor="#0652dc" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32.7" r="28.9" fill="#98a9b8" />
      <circle
        cx="32"
        cy="32"
        r="28.6"
        fill={'url(#' + blue + ')'}
        stroke="#fff"
        strokeWidth=".7"
      />
      <g fill="none" stroke="#fff" transform="rotate(-1 32 32)">
        <circle
          cx="32"
          cy="32"
          r="25.4"
          strokeWidth="2.6"
          strokeDasharray={'.85 ' + ((2 * Math.PI * 25.4) / 48 - 0.85)}
        />
        <circle
          cx="32"
          cy="32"
          r="24.1"
          strokeWidth="5.2"
          strokeDasharray={'1.2 ' + ((2 * Math.PI * 24.1) / 24 - 1.2)}
        />
      </g>
      <path
        d="M12.2 52.5 28 28 52.5 12.2 36 36Z"
        fill="#031d54"
        opacity=".35"
        transform="translate(0 1)"
      />
      <path d="M12 52 28.2 28.2 32 32Z" fill="#fff" />
      <path d="M12 52 35.8 35.8 32 32Z" fill="#d6d8e0" />
      <path d="M52 12 28.2 28.2 32 32Z" fill="#ff3a34" />
      <path d="M52 12 35.8 35.8 32 32Z" fill="#d31427" />
    </>
  );
}

function SettingsGlyph() {
  const metal = useId();
  const silver = 'url(#' + metal + ')';
  return (
    <>
      <defs>
        <linearGradient id={metal} x2=".1" y2="1">
          <stop stopColor="#fff" />
          <stop offset=".5" stopColor="#cbcdd0" />
          <stop offset="1" stopColor="#8d909a" />
        </linearGradient>
      </defs>
      <circle
        cx="32"
        cy="32"
        r="28"
        fill="#292b31"
        stroke={silver}
        strokeWidth="2"
      />
      <circle
        cx="32"
        cy="32"
        r="25.1"
        fill="none"
        stroke="#9fa3ae"
        strokeWidth="3"
        strokeDasharray="1.3 1.99"
      />
      <circle cx="32" cy="32" r="20" fill="#383a42" stroke="#727780" />
      <circle
        cx="32"
        cy="32"
        r="18"
        fill="none"
        stroke={silver}
        strokeWidth="6"
        strokeDasharray="2.35 2.36"
      />
      <path
        d="M32 32V16m0 16L18 40m14-8 14 8"
        fill="none"
        stroke={silver}
        strokeWidth="4.5"
      />
      <circle
        cx="32"
        cy="32"
        r="15"
        fill="none"
        stroke={silver}
        strokeWidth="3"
      />
      <circle cx="32" cy="32" r="7" fill={silver} />
      <circle cx="32" cy="32" r="4.7" fill="#363841" />
    </>
  );
}

function CodexGlyph() {
  const cloud = useId();
  return (
    <>
      <defs>
        <radialGradient id={cloud} cx=".42" cy="0" r="1">
          <stop stopColor="#d2ceff" />
          <stop offset=".5" stopColor="#6ca7ff" />
          <stop offset="1" stopColor="#1364e8" />
        </radialGradient>
      </defs>
      <path
        d={CLOUD}
        fill="#1865db"
        opacity=".22"
        transform="translate(0 1.5)"
      />
      <path d={CLOUD} fill={'url(#' + cloud + ')'} />
      <path
        d={PROMPT}
        fill="none"
        stroke="white"
        strokeWidth="4.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  );
}

function NotesGlyph() {
  const gold = useId();
  return (
    <>
      <defs>
        <linearGradient id={gold} x2="0" y2="1">
          <stop stopColor="#ffda36" />
          <stop offset="1" stopColor="#ffb918" />
        </linearGradient>
      </defs>
      <path fill={'url(#' + gold + ')'} d="M0 0h64v18H0z" />
      <path
        stroke="#c7c7ce"
        strokeWidth="1.1"
        d="M0 19h64M0 30h64M0 41h64M0 52h64M0 63h64"
      />
      <path
        stroke="#c38500"
        opacity=".6"
        strokeWidth="1.45"
        strokeDasharray="1.8 2"
        d="M0 14h64"
      />
      <path
        stroke="#fff"
        strokeWidth="1.45"
        strokeDasharray="1.8 2"
        d="M0 14.8h64"
      />
    </>
  );
}

const GLYPHS: Record<AppId, ReactNode> = {
  files: <FinderGlyph />,
  brief: <MailGlyph />,
  browser: <SafariGlyph />,
  settings: <SettingsGlyph />,
  agent: <CodexGlyph />,
  notes: <NotesGlyph />,
  chat: (
    <g transform="translate(3 3)">
      <SlackMark size={58} />
    </g>
  ),
  claude: (
    <g fill="#fffaf1">
      <ClaudeRays />
    </g>
  ),
  sheet: (
    <g fill="white">
      <rect x="9" y="51" width="46" height="3.6" rx="1.8" />
      {[29, 15, 21, 9].map((top, index) => (
        <rect
          key={top}
          x={11 + 11 * index}
          y={top}
          width="8.8"
          height={48 - top}
          rx="1.5"
        />
      ))}
    </g>
  ),
  code: (
    <>
      <rect
        x="3.5"
        y="3.5"
        width="57"
        height="57"
        rx="12"
        fill="#131416"
        stroke="#505158"
        strokeWidth="1.3"
      />
      <path
        d="M13 17l10 9-10 9m14 1h14"
        fill="none"
        stroke="white"
        strokeWidth="3.3"
        strokeLinejoin="round"
      />
    </>
  ),
};

type AppIconProps = { id: AppId };
export function AppIcon({ id }: AppIconProps) {
  const fillId = useId();
  const clipId = useId();
  return (
    <svg viewBox="0 0 64 64" width="52" height="52" aria-hidden="true">
      <defs>
        <linearGradient id={fillId} x2="0" y2="1">
          <stop stopColor={COLORS[id][0]} />
          <stop offset="1" stopColor={COLORS[id][1]} />
        </linearGradient>
        <clipPath id={clipId}>
          <rect width="64" height="64" rx="14" />
        </clipPath>
      </defs>
      <g clipPath={'url(#' + clipId + ')'}>
        <rect width="64" height="64" fill={'url(#' + fillId + ')'} />
        {GLYPHS[id]}
        <rect
          x=".5"
          y=".5"
          width="63"
          height="63"
          rx="13.5"
          fill="none"
          stroke="#fff"
          opacity=".35"
        />
      </g>
    </svg>
  );
}

export function FolderIcon() {
  const fillId = useId();
  return (
    <svg viewBox="0 0 74 60" width="66" height="54" aria-hidden="true">
      <defs>
        <linearGradient id={fillId} x2="0" y2="1">
          <stop stopColor="#8ae1ff" />
          <stop offset="1" stopColor="#40a8ee" />
        </linearGradient>
      </defs>
      <path fill="#117abc" d="M2 8q0-5 5-5h19l7 6h34q5 0 5 5v38H2z" />
      <rect x="6" y="12" width="62" height="37" rx="3" fill="#effaff" />
      <rect
        x="1.5"
        y="15"
        width="71"
        height="42"
        rx="5"
        fill={'url(#' + fillId + ')'}
        stroke="#84dafa"
      />
    </svg>
  );
}
