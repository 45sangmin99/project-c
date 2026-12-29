import Image from 'next/image';
import type { AppId } from './windows';

export function AppIcon({
  app,
  size = 18,
}: {
  readonly app: AppId | 'submit' | 'antigravity';
  readonly size?: number;
}) {
  const file = app === 'files' ? 'folder' : app === 'orca' ? 'raon' : app;
  const ext = app === 'codex' || app === 'antigravity' ? 'png' : 'svg';
  const padded = app === 'orca' || app === 'codex';
  const tile = padded || app === 'antigravity';
  return (
    <Image
      loading="eager"
      unoptimized
      draggable={false}
      alt=""
      width={size}
      height={app === 'files' ? Math.round((size * 76) / 88) : size}
      src={'/solver/' + file + '.' + ext}
      style={{
        borderRadius: tile ? '23%' : undefined,
        background: tile ? 'white' : undefined,
        padding: padded ? size * 0.12 : undefined,
      }}
    />
  );
}

export function Avatar({
  me = false,
  size = 36,
}: {
  me?: boolean;
  size?: number;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 50 50" aria-hidden="true">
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
