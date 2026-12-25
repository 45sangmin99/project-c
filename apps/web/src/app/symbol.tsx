const PATHS = {
  company:
    'M3 21h18M5 21V4a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v17m0-13h4a1 1 0 0 1 1 1v12M8.5 7h3M8.5 11h3M8.5 15h3M10 19v2',
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4.5 21a7.5 6 0 0 1 15 0Z',
  play: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM10 8.5l5.5 3.5-5.5 3.5z',
  terminal: 'M3 5l7 7-7 7m10 0h8',
  time: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l3 2',
  message:
    'M4.5 3h11A2.5 2.5 0 0 1 18 5.5v7a2.5 2.5 0 0 1-2.5 2.5H8l-6 4V5.5A2.5 2.5 0 0 1 4.5 3ZM22 8v13l-4.5-3h-6',
  file: 'M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-7-7Zm0 0v7h7M8 13h8m-8 4h6',
  folder:
    'M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8L9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z',
  more: 'M6 9l6 6 6-6',
  send: 'M3 11l18-8-7.5 18-3-7.5L3 11Zm7.5 2.5L21 3',
  close: 'M6 6l12 12M6 18 18 6',
  menu: 'M3 6h18M3 12h18M3 18h18',
  headset:
    'M3 15v-3a9 9 0 0 1 18 0v5a4 4 0 0 1-4 4h-4M3 12h4v6H5a2 2 0 0 1-2-2Zm18 0h-4v6h3',
  reset: 'M3 5v5h5M3.2 10a9 9 0 1 1 1.4 7',
  box: 'M12 2 2 7v10l10 5 10-5V7L12 2Zm0 20V12L2 7m10 5 10-5M7 4.5l10 5',
  code: 'm6 6-5 6 5 6m12-12 5 6-5 6M14 3l-4 18',
  server: 'M3 3h18v7H3zM3 14h18v7H3zM6 6.5h1M6 17.5h1',
};
type SymbolProps = { name: keyof typeof PATHS; size?: number };
export function SymbolIcon({ name, size = 20 }: SymbolProps) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
