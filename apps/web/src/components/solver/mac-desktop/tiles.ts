import {
  DOCK,
  MIN_WIDTH,
  type AppId,
  type Bounds,
  type Size,
} from '../windows';

// 포커스 순서와 배치 순서를 분리해 창을 클릭할 때 타일이 움직이지 않게 한다.
export function tileWindows(
  stack: readonly AppId[],
  area: Size,
): Partial<Record<AppId, Bounds>> {
  const apps = DOCK.filter((app) => stack.includes(app));
  const count = apps.length;
  const tiles: Partial<Record<AppId, Bounds>> = {};
  if (!count) {
    return tiles;
  }
  const gap = 12;
  const available = Math.max(
    1,
    Math.floor((area.width + gap) / (MIN_WIDTH + gap)),
  );
  // 편집기와 Orca는 본문 폭이 490px보다 좁으면 사이드바가 본문 위에 뜬다.
  const editorWidth = 490 + 12;
  const editors: AppId[] = apps.filter(
    (app) => app === 'vsc' || app === 'orca',
  );
  const others = apps.filter((app) => !editors.includes(app));
  const fullRows = area.width < editorWidth * 2 + gap ? editors : [];
  const regular = fullRows.length ? others : apps;
  const sideBySide = editors.length > 0 && !fullRows.length;
  const canFitThree =
    !sideBySide || area.width >= editorWidth + 2 * (MIN_WIDTH + gap);
  const columns = Math.min(
    available,
    Math.max(1, regular.length),
    count > 4 && canFitThree ? 3 : 2,
  );
  const regularRows = Math.ceil(regular.length / columns);
  const rows = regularRows + fullRows.length;
  // 가용 높이가 부족한 경우, 아래 행까지 스크롤해 각 앱의 조작부에 접근한다.
  const minTileHeight = 228;
  const height = Math.max(
    Math.min(area.height, minTileHeight),
    (area.height - gap * (rows - 1)) / rows,
  );
  if (!fullRows.length && count === 3 && columns === 2) {
    const main = apps.includes('orca')
      ? 'orca'
      : apps.includes('vsc')
        ? 'vsc'
        : apps[2];
    const width = (area.width - gap) / 2;
    const [first, second] = apps.filter((app) => app !== main);
    tiles[first] = { x: 0, y: 0, width, height };
    tiles[second] = { x: 0, y: height + gap, width, height };
    tiles[main] = { x: width + gap, y: 0, width, height: height * 2 + gap };
    return tiles;
  }
  if (!fullRows.length && count === 4 && columns === 2) {
    // 여울의 네 기본 앱은 왼쪽 열에 Slack과 자료, 오른쪽에 Orca와 편집기를 둔다.
    [regular[1], regular[2]] = [regular[2], regular[1]];
  }
  // 세 열에서는 편집기 두 개가 같은 열에 오도록 나눠 최소 본문 폭을 확보한다.
  if (columns === 3 && sideBySide) {
    const firstWidth = Math.max(editorWidth, (area.width - 2 * gap) / 3);
    const rest = [...others];
    for (let row = 0; row < regularRows; row++) {
      const first = editors[row] ?? rest.shift();
      if (!first) {
        break;
      }
      const next = rest.splice(0, 2);
      const y = row * (height + gap);
      tiles[first] = {
        x: 0,
        y,
        width: next.length ? firstWidth : area.width,
        height,
      };
      for (const [i, app] of next.entries()) {
        const width = (area.width - firstWidth) / next.length - gap;
        tiles[app] = {
          x: firstWidth + gap + i * (width + gap),
          y,
          width,
          height,
        };
      }
    }
    return tiles;
  }
  for (const [index, app] of regular.entries()) {
    const row = Math.floor(index / columns);
    const size = Math.min(columns, regular.length - row * columns);
    const width = (area.width - (size - 1) * gap) / size;
    tiles[app] = {
      x: (index % columns) * (width + gap),
      y: row * (height + gap),
      width,
      height,
    };
  }
  for (const [index, app] of fullRows.entries()) {
    tiles[app] = {
      x: 0,
      y: (regularRows + index) * (height + gap),
      width: area.width,
      height,
    };
  }
  return tiles;
}
