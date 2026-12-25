import { useId } from 'react';
import {
  type LucideIcon,
  CodeXml,
  Check,
  ChartNoAxesCombined,
  Search,
  Send,
  Workflow,
  Layers3,
  ScanLine,
  FileQuestion,
  MessageSquareText,
  Braces,
} from 'lucide-react';
import type { Problem } from './catalog';

const PALETTES = {
  '프롬프트 설계': ['#ebe6ff', '#855bfe', '#5630cf'],
  '코드 검증': ['#dbf4ff', '#3e95ff', '#1e57d8'],
  '데이터 분석': ['#d4f6ec', '#1ac6aa', '#078683'],
  '문제 정의': ['#ffe4d9', '#ff8d5d', '#e65849'],
  자동화: ['#fff1cb', '#ffb52d', '#ed781f'],
  알고리즘: ['#dfe5ff', '#6c8aff', '#3949cb'],
};
const SYMBOLS: Record<string, LucideIcon> = {
  support: MessageSquareText,
  coupon: CodeXml,
  cart: ChartNoAxesCombined,
  meeting: Workflow,
  scope: FileQuestion,
  queue: Layers3,
  audit: ScanLine,
  ratio: ChartNoAxesCombined,
  ground: Braces,
  workflow: Workflow,
};
export function Cover({ problem }: { problem: Problem }) {
  const id = useId().replaceAll(':', '');
  const [bg, accent, deep] = PALETTES[problem.goal];
  const SymbolIcon = SYMBOLS[problem.id] ?? Braces;
  const BadgeIcon =
    problem.goal === '코드 검증'
      ? Search
      : problem.goal === '프롬프트 설계'
        ? Send
        : Check;
  return (
    <div className="cover" style={{ backgroundColor: bg, color: accent }}>
      <svg viewBox="0 0 350 148" aria-hidden="true">
        <defs>
          <linearGradient id={id} x2="0.6" y2="1">
            <stop stopColor={accent} />
            <stop offset="1" stopColor={deep} />
          </linearGradient>
        </defs>
        <g stroke="white" fill="none" opacity=".8">
          <ellipse
            cx="175"
            cy="74"
            rx="134"
            ry="38"
            transform="rotate(-12 175 74)"
          />
          <circle cx="175" cy="78" r="94" strokeDasharray="3 6" />
        </g>
        <path
          d="M74 52q8-1 9-10 1 9 9 10-8 1-9 10-1-9-9-10m183 49q6 0 7-8 1 8 7 8-6 1-7 8-1-7-7-8"
          fill={accent}
        />
        <g fill="white">
          <circle cx="252" cy="33" r="5" />
          <circle cx="101" cy="107" r="4" />
        </g>
        <g className="floating">
          <g transform="translate(179 74) rotate(10)">
            <rect x="-40" y="-43" width="86" height="81" rx="19" fill="white" />
          </g>
          <g transform="translate(167 75) rotate(-9)">
            <rect x="-44" y="-40" width="87" height="87" rx="21" fill={deep} />
            <rect
              x="-44"
              y="-44"
              width="87"
              height="87"
              rx="21"
              fill={'url(#' + id + ')'}
              stroke="white"
              strokeOpacity=".55"
              strokeWidth="1.5"
            />
            <SymbolIcon
              x="-26"
              y="-26"
              size={52}
              stroke="white"
              strokeWidth={1.85}
            />
          </g>
          <g transform="translate(215 95) rotate(12)">
            <circle r="24" fill="white" />
            <BadgeIcon
              size={26}
              strokeWidth={2.6}
              x="-13"
              y="-13"
              stroke={deep}
            />
          </g>
        </g>
      </svg>
    </div>
  );
}
