import { BUS_EXAMPLE } from './bus-example';

// 편집기에 표시하는 코드와 미리보기에 쓰는 본문을 동일하게 유지한다.
const [, library, cityHall] = BUS_EXAMPLE.stops;
export const COMPARISON_MARKUP = `<h1>${library.name} 추천</h1>
<p>101번 · 203번 경유 · ${cityHall.name}보다 평균 ${cityHall.distance - library.distance}m 더 가까워요.</p>
<div>${library.name}
  <meter max="${cityHall.distance}" value="${library.distance}"></meter> ${library.distance}m
</div>
<div>${cityHall.name}
  <meter max="${cityHall.distance}" value="${cityHall.distance}"></meter> ${cityHall.distance}m
</div>`;

export const COMPARISON_HTML = `<!doctype html>
<html lang="ko">
<meta charset="utf-8">
<title>정류장 후보별 평균 도보 거리</title>
<style>
  * { box-sizing: border-box }
  body {
    margin: 0; padding: 0 6%; display: grid; align-content: center;
    min-height: 100vh; color: #31241c; background: #fffbf3;
    font: 600 clamp(12px, 3.4vw, 17px)/1.4 system-ui, sans-serif;
    letter-spacing: -.025em; font-variant-numeric: tabular-nums;
  }
  h1 { margin: 0; font-size: 1.35em; letter-spacing: -.04em }
  p { margin: .15em 0 .4em; color: #715b4b; font-size: .86em }
  div {
    display: grid; grid-template-columns: 4.4em 1fr 3.2em;
    gap: .6em; align-items: center; padding-top: .4em;
  }
  meter {
    width: 100%; height: .63em; appearance: none;
    border: 0; border-radius: 1em; background: #f3e9da; overflow: hidden;
    --bar: #cd652b;
  }
  div:last-child meter { --bar: #b89a81 }
  meter::-webkit-meter-bar { background: transparent; border: 0 }
  meter::-webkit-meter-optimum-value { background: var(--bar); border-radius: 1em }
  meter::-moz-meter-bar { background: var(--bar); border-radius: 1em }
</style>
<body>${COMPARISON_MARKUP}</body>
</html>`;
