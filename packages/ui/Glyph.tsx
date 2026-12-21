// Each server uses the same graphite tile and a solid, cut-out silver mark.
const serverMarks = [
  // Gamepad
  "M35 29H65Q76 29 79 42L84 65Q86 76 76 76Q71 76 61 64H39Q29 76 24 76Q14 76 16 65L21 42Q24 29 35 29Z M31 39H37V45H43V51H37V57H31V51H25V45H31Z M56 52a4 4 0 1 0 8 0a4 4 0 1 0-8 0 M65 43a4 4 0 1 0 8 0a4 4 0 1 0-8 0",
  // Cat
  "M23 48 24 27Q24 21 29 24L42 32Q50 30 58 32L71 24Q76 21 76 27L77 48C85 69 66 76 50 76S15 69 23 48Z M34 52a3 4 0 1 0 6 0a3 4 0 1 0-6 0 M60 52a3 4 0 1 0 6 0a3 4 0 1 0-6 0 M47 58Q44 58 46 61L49 64Q50 65 51 64L54 61Q56 58 53 58Z",
  // Moon and star
  "M47 21C28 23 16 40 22 59S51 86 68 73Q76 67 78 58Q79 54 75 56C50 69 33 43 49 25Q52 20 47 21Z M65 21Q67 21 68 26Q69 32 77 33Q82 35 77 37Q69 38 68 44Q66 51 64 44Q62 38 55 37Q50 35 55 33Q62 32 64 25Z",
  // Headphones
  "M20 52C20 11 80 11 80 52V64Q80 75 69 75H65Q61 75 61 70V51Q61 46 66 46H71C67 24 33 24 29 46H34Q39 46 39 51V70Q39 75 35 75H31Q20 75 20 64Z",
  // Jungle leaf
  "M28 68C13 52 25 31 52 27Q67 25 74 20Q78 18 78 24C80 62 64 82 39 73L62 44Q64 41 61 43L30 76Q25 81 22 77Q20 74 28 68Z",
  // Hot bowl
  "M20 46Q17 46 18 50Q21 66 38 71Q38 77 43 77H57Q62 77 62 71Q79 66 82 50Q83 46 80 46Z M31 39C22 29 35 20 36 25C34 32 43 32 37 39Q34 42 31 39Z M47 38C36 28 50 13 51 21C49 28 60 30 53 38Q50 41 47 38Z M63 39C54 29 67 20 68 25C66 32 75 32 69 39Q66 42 63 39Z",
  // Music
  "M33 57V35Q33 30 38 29L71 21Q76 20 76 25V62C76 76 51 78 51 65Q51 55 68 54V39L41 46V68C41 82 16 85 16 71Q16 60 33 57Z",
  // Airplane
  "M21 39Q18 39 17 43L17 48Q17 50 20 51L43 55V69L35 75V80L50 77L65 80V75L57 69V55L80 51Q83 50 83 48V43Q82 40 79 39L57 32V24C57 13 43 13 43 24V32Z",
  // Pizza
  "M23 72 35 33Q63 36 69 61L28 77Q21 80 23 72Z M38 50a5 5 0 1 0 10 0a5 5 0 1 0-10 0 M51 58a4 4 0 1 0 8 0a4 4 0 1 0-8 0 M33 63a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M38 28C30 26 33 17 41 19Q73 24 81 55C83 62 74 64 72 57Q64 32 38 28Z",
  // Planet
  "M26 53A24 24 0 0 1 67 33Q53 45 26 53Z M33 67Q60 60 74 47A24 24 0 0 1 33 67Z M23 47C-4 69 30 72 68 47C91 31 89 19 69 28Q86 25 65 41Q52 51 30 56Q13 60 23 47Z",
  // Dice
  "M35 20H65Q80 20 80 35V65Q80 80 65 80H35Q20 80 20 65V35Q20 20 35 20Z M30 35a5 5 0 1 0 10 0a5 5 0 1 0-10 0 M60 35a5 5 0 1 0 10 0a5 5 0 1 0-10 0 M45 50a5 5 0 1 0 10 0a5 5 0 1 0-10 0 M30 65a5 5 0 1 0 10 0a5 5 0 1 0-10 0 M60 65a5 5 0 1 0 10 0a5 5 0 1 0-10 0",
  // Camera
  "M17 41Q17 32 26 32H34L39 25Q40 23 44 23H56Q60 23 61 25L66 32H74Q83 32 83 41V66Q83 75 74 75H26Q17 75 17 66Z M34 52a16 16 0 1 0 32 0a16 16 0 1 0-32 0 M40 52a10 10 0 1 0 20 0a10 10 0 1 0-20 0 M68 40a3 3 0 1 0 6 0a3 3 0 1 0-6 0",
];

function serverTile(path: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="240" height="240">
    <defs>
      <linearGradient id="rim" x2="0" y2="1">
        <stop stop-color="#252527"/><stop offset="1" stop-color="#050505"/>
      </linearGradient>
      <linearGradient id="face" x1=".65" y1="0" x2=".35" y2="1">
        <stop stop-color="#29292a"/><stop offset="1" stop-color="#111112"/>
      </linearGradient>
      <linearGradient id="silver" x1=".28" y1=".21" x2=".73" y2=".78">
        <stop stop-color="#bcbdbf"/><stop offset=".41" stop-color="#e1e1e2"/>
        <stop offset=".5" stop-color="#f9f9fa"/><stop offset=".6" stop-color="#e3e3e4"/>
        <stop offset="1" stop-color="#a3a3a5"/>
      </linearGradient>
      <clipPath id="inside"><rect x="5" y="5" width="90" height="90" rx="20"/></clipPath>
      <filter id="lift" x="-45%" y="-35%" width="210%" height="200%">
        <feGaussianBlur stdDeviation="3.5"/>
      </filter>
    </defs>
    <rect width="100" height="100" rx="25" fill="url(#rim)"/>
    <g clip-path="url(#inside)">
      <rect width="100" height="100" fill="url(#face)"/>
      <path d="M0 26 100 82V100L0 45Z M45 0H61L100 38V56Z M0 86 42 47 53 58 8 100Z" fill="#fff" opacity=".034"/>
      <g fill-rule="evenodd">
        <path d="${path}" transform="translate(2 5)" filter="url(#lift)" opacity=".97"/>
        <path d="${path}" transform="translate(0 1)" fill="#767678"/>
        <path d="${path}" fill="url(#silver)"/>
      </g>
    </g>
  </svg>`;
}

const serverArt = serverMarks.map(
  (path) => "data:image/svg+xml," + encodeURIComponent(serverTile(path)),
);

// A shared rounded frame keeps the monochrome avatars legible at small sizes.
const faces = [
  '<circle cx="50" cy="41" r="10"/><path d="M31 68C33 53 67 53 69 68"/>',
  '<circle cx="50" cy="50" r="17.5" stroke-width="7"/><circle cx="72" cy="28" r="5" fill="white" stroke="none"/>',
  '<path d="M39 37v5m22-5v5M32 54c6 17 30 17 36 0"/>',
  '<path d="M50 68C42 62 29 53 29 43C29 31 43 28 50 38C57 28 71 31 71 43C71 53 58 62 50 68Z"/>',
  '<path d="M50 28Q53 47 72 50Q53 53 50 72Q47 53 28 50Q47 47 50 28Z"/>',
  '<path d="M40 49Q32 34 39 29Q46 27 47 46H53Q54 27 61 29Q68 34 60 49C72 55 69 71 50 71S28 55 40 49Z" stroke-width="5.4"/><path d="M44 58h.1M56 58h.1" stroke-width="5"/>',
  '<path d="M47 29A21 21 0 1 0 71 53A17 17 0 0 1 47 29Z"/>',
  '<path d="M30 45 50 29 70 45V66H30Z"/><path d="M50 66V54"/>',
  '<path d="M50 39C58 19 81 42 61 50C81 58 58 81 50 61C42 81 19 58 39 50C19 42 42 19 50 39Z"/>',
  '<path d="M32 67V48a18 18 0 1 1 36 0v19l-9-6-9 6-9-6Z"/><path d="M44 47v2m12-2v2" stroke-width="5"/>',
  '<circle cx="50" cy="50" r="11"/><path d="M50 28v2m0 40v2M28 50h2m40 0h2M34 34l2 2m28 28 2 2M34 66l2-2m28-28 2-2" stroke-width="5"/>',
  '<path d="M31 51V34L42 41Q50 38 58 41L69 34V51Q69 68 50 68T31 51Z"/><path d="M43 53h.1m14 0h.1"/>',
  '<path d="M29 50h9l7-17 10 34 7-17h9"/>',
  '<path d="M50 29A21 21 0 0 1 50 71A21 21 0 0 1 50 29Z"/><path d="M50 29A10.5 10.5 0 0 1 50 50A10.5 10.5 0 0 0 50 71"/>',
  '<path d="M50 30 57 43 71 45 61 55 63 69 50 62 37 69 39 55 29 45 43 43Z"/>',
  '<path d="M31 48Q33 32 50 32T69 48Q69 63 50 63L38 70V61Q31 57 31 48Z"/><path d="M42 48h.1m15.9 0h.1"/>',
];
export function Glyph({
  id,
  server = false,
  size = 36,
}: {
  id: number;
  server?: boolean;
  size?: number;
}) {
  if (server)
    return (
      <img
        className="glyph"
        src={serverArt[id % serverArt.length]}
        width={size}
        height={size}
        draggable={false}
        alt=""
      />
    );
  return (
    <svg
      className="glyph"
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-hidden="true"
    >
      <rect width="100" height="100" rx="25" fill="#080809" />
      <g
        fill="none"
        stroke="#fafafa"
        strokeWidth="6.3"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path
          strokeWidth="7"
          d="M50 13C67 13 75 13 81 19S87 33 87 50S87 75 81 81S67 87 50 87S25 87 19 81S13 67 13 50S13 25 19 19S33 13 50 13Z"
        />
        {/* Only the fixed, local SVG marks above are inserted here. */}
        <g dangerouslySetInnerHTML={{ __html: faces[id % faces.length] }} />
      </g>
    </svg>
  );
}
