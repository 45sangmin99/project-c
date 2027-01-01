/** 가운데 작업 칸의 배치. 칸은 둘로 나뉘기를 되풀이한 나무이고, 칸마다 탭이 따로 있다. */
import { z } from 'zod';

export type Tab =
  | { readonly kind: 'start'; readonly id: string; readonly tree: string }
  | { readonly kind: 'session'; readonly id: string }
  | { readonly kind: 'file'; readonly id: string }
  | { readonly kind: 'terminal'; readonly id: string }
  | { readonly kind: 'problem'; readonly id: string }
  /** 변경 비교. id는 file-key.ts의 changeKey다. */
  | { readonly kind: 'change'; readonly id: string }
  /** 충돌 풀기. id는 main에 합칠 브랜치다. */
  | { readonly kind: 'merge'; readonly id: string }
  /** 켜 둔 서버의 화면. id는 preview-state.ts의 previewId다. */
  | { readonly kind: 'preview'; readonly id: string };
export type Direction = 'row' | 'column';
export type Zone = 'center' | 'left' | 'right' | 'top' | 'bottom';
export interface Pane {
  readonly id: string;
  readonly tabs: readonly Tab[];
  /** 보고 있는 탭의 열쇠 */
  readonly active: string | null;
}
type LayoutNode =
  | { readonly type: 'pane'; readonly id: string }
  | {
      readonly type: 'split';
      readonly id: string;
      readonly direction: Direction;
      readonly ratio: number;
      readonly first: LayoutNode;
      readonly second: LayoutNode;
    };
export interface Layout {
  readonly root: LayoutNode;
  readonly panes: readonly Pane[];
  readonly focus: string;
  /** 가운데 전체로 넓힌 칸 */
  readonly zoom: string | null;
  readonly nextId: number;
}
export interface Rect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}
export type LayoutAction =
  | {
      readonly type: 'open';
      readonly tab: Tab;
      /** 넣지 않으면 보던 칸에 연다. */
      readonly pane?: string;
      /** 대화 속의 파일은 대화를 덮지 않게, 파일을 보던 옆 칸이 있으면 거기에 연다. */
      readonly fromChat?: boolean;
    }
  | {
      readonly type: 'open-below';
      readonly tab: Tab;
      readonly canSplit: boolean;
    }
  | { readonly type: 'close'; readonly key: string }
  /** 서버에 없는 세션이나 터미널의 탭을 한꺼번에 닫는다. */
  | { readonly type: 'keep'; readonly isKept: (tab: Tab) => boolean }
  | { readonly type: 'focus'; readonly pane: string }
  | {
      readonly type: 'split';
      readonly pane: string;
      readonly direction: Direction;
    }
  | {
      readonly type: 'drop';
      readonly key: string;
      readonly pane: string;
      readonly zone: Zone;
    }
  | { readonly type: 'close-pane'; readonly pane: string }
  | { readonly type: 'zoom'; readonly pane: string | null }
  | { readonly type: 'resize'; readonly split: string; readonly ratio: number };

export const mainSession: Tab = { kind: 'session', id: 'main' };
export const problemTab: Tab = { kind: 'problem', id: 'problem' };

export const MIN_SPLIT_WIDTH = 560;
export const MIN_SPLIT_HEIGHT = 440;

export function tabKey(tab: Tab): string {
  return tab.kind + ':' + tab.id;
}

export function createLayout(tabs: readonly Tab[]): Layout {
  const first = tabs.at(0);
  return {
    root: { type: 'pane', id: 'pane-1' },
    panes: [{ id: 'pane-1', tabs, active: first ? tabKey(first) : null }],
    focus: 'pane-1',
    zoom: null,
    nextId: 2,
  };
}

export function findPane(layout: Layout, id: string): Pane {
  const pane = layout.panes.find((item) => item.id === id);
  if (!pane) {
    throw new Error(`없는 칸: ${id}`);
  }
  return pane;
}

export function activeTab(pane: Pane): Tab | undefined {
  return pane.tabs.find((tab) => tabKey(tab) === pane.active);
}

function paneWith(layout: Layout, key: string): Pane | undefined {
  return layout.panes.find((pane) =>
    pane.tabs.some((tab) => tabKey(tab) === key),
  );
}

function updatePane(layout: Layout, next: Pane): Layout {
  return {
    ...layout,
    panes: layout.panes.map((pane) => (pane.id === next.id ? next : pane)),
  };
}

function addTab(pane: Pane, tab: Tab, replaceStart = false): Pane {
  const current = pane.tabs.findIndex((item) => tabKey(item) === pane.active);
  const replace = replaceStart && pane.tabs[current]?.kind === 'start';
  const at = current + 1;
  return {
    ...pane,
    tabs: replace
      ? pane.tabs.with(current, tab)
      : [...pane.tabs.slice(0, at), tab, ...pane.tabs.slice(at)],
    active: tabKey(tab),
  };
}

function withoutTab(pane: Pane, key: string): Pane {
  const at = pane.tabs.findIndex((tab) => tabKey(tab) === key);
  const tabs = pane.tabs.filter((tab) => tabKey(tab) !== key);
  const near = tabs.at(Math.max(0, at - 1));
  return {
    ...pane,
    tabs,
    active: pane.active === key ? (near ? tabKey(near) : null) : pane.active,
  };
}

/** 가려진 칸으로 가면 원래 크기로 돌린다. */
function focusPane(layout: Layout, id: string): Layout {
  return {
    ...layout,
    focus: id,
    zoom: layout.zoom === id ? id : null,
  };
}

function replaceNode(
  node: LayoutNode,
  id: string,
  next: LayoutNode,
): LayoutNode {
  if (node.id === id) {
    return next;
  }
  return node.type === 'pane'
    ? node
    : {
        ...node,
        first: replaceNode(node.first, id, next),
        second: replaceNode(node.second, id, next),
      };
}

function removeNode(node: LayoutNode, id: string): LayoutNode {
  if (node.type === 'pane') {
    return node;
  }
  if (node.first.id === id) {
    return node.second;
  }
  if (node.second.id === id) {
    return node.first;
  }
  return {
    ...node,
    first: removeNode(node.first, id),
    second: removeNode(node.second, id),
  };
}

function dropPane(layout: Layout, id: string): Layout {
  const at = layout.panes.findIndex((pane) => pane.id === id);
  const panes = layout.panes.filter((pane) => pane.id !== id);
  const near = panes[Math.max(0, at - 1)];
  return {
    ...layout,
    root: removeNode(layout.root, id),
    panes,
    focus: layout.focus === id ? near.id : layout.focus,
    zoom: null,
  };
}

/** 빈 칸은 하나만 남았을 때만 둔다. */
function dropIfEmpty(layout: Layout, id: string): Layout {
  return layout.panes.length > 1 && !findPane(layout, id).tabs.length
    ? dropPane(layout, id)
    : layout;
}

function splitPane(
  layout: Layout,
  {
    pane,
    direction,
    isBefore = false,
    ratio = 0.5,
  }: {
    readonly pane: string;
    readonly direction: Direction;
    readonly isBefore?: boolean;
    readonly ratio?: number;
  },
): Layout {
  const id = 'pane-' + layout.nextId;
  const old: LayoutNode = { type: 'pane', id: pane };
  const added: LayoutNode = { type: 'pane', id };
  return {
    root: replaceNode(layout.root, pane, {
      type: 'split',
      id: 'split-' + layout.nextId,
      direction,
      ratio,
      first: isBefore ? added : old,
      second: isBefore ? old : added,
    }),
    panes: [...layout.panes, { id, tabs: [], active: null }],
    focus: id,
    zoom: null,
    nextId: layout.nextId + 1,
  };
}

function moveTab(layout: Layout, tab: Tab, to: string): Layout {
  const from = paneWith(layout, tabKey(tab));
  const taken = from
    ? updatePane(layout, withoutTab(from, tabKey(tab)))
    : layout;
  const placed = updatePane(taken, addTab(findPane(taken, to), tab));
  return focusPane(
    from && from.id !== to ? dropIfEmpty(placed, from.id) : placed,
    to,
  );
}

function openTab(
  layout: Layout,
  { tab, pane, fromChat }: Extract<LayoutAction, { type: 'open' }>,
): Layout {
  const key = tabKey(tab);
  const shown = paneWith(layout, key);
  if (shown) {
    const focused = focusPane(
      updatePane(layout, { ...shown, active: key }),
      shown.id,
    );
    // 시작 화면에서 이미 열린 항목을 골랐을 때만 새 탭을 닫는다. 탭 전환은 그대로 둔다.
    const start = pane && activeTab(findPane(layout, pane));
    return start && start.kind === 'start' && tab.kind !== 'start'
      ? reduceLayout(focused, { type: 'close', key: tabKey(start) })
      : focused;
  }
  let target = findPane(layout, pane ?? layout.focus);
  const kindOf = (item: Pane) => activeTab(item)?.kind;
  if (!pane && kindOf(target) === 'terminal' && tab.kind !== 'terminal') {
    target = layout.panes.find((item) => kindOf(item) !== 'terminal') ?? target;
  }
  if (fromChat) {
    const origin = target.id;
    target =
      layout.panes.find((item) => {
        const kind = kindOf(item);
        return item.id !== origin && kind !== 'session' && kind !== 'terminal';
      }) ?? target;
  }
  const opened = addTab(target, tab, tab.kind !== 'start');
  return focusPane(updatePane(layout, opened), target.id);
}

export function reduceLayout(layout: Layout, action: LayoutAction): Layout {
  switch (action.type) {
    case 'open':
      return openTab(layout, action);
    case 'open-below': {
      const key = tabKey(action.tab);
      const terminal = layout.panes.find(
        (pane) => activeTab(pane)?.kind === 'terminal',
      );
      if (paneWith(layout, key) || terminal || !action.canSplit) {
        return openTab(layout, {
          type: 'open',
          tab: action.tab,
          pane: terminal?.id,
        });
      }
      const split = splitPane(layout, {
        pane: layout.focus,
        direction: 'column',
        ratio: 0.65,
      });
      return moveTab(split, action.tab, split.focus);
    }
    case 'close': {
      const pane = paneWith(layout, action.key);
      return pane
        ? dropIfEmpty(updatePane(layout, withoutTab(pane, action.key)), pane.id)
        : layout;
    }
    case 'keep': {
      const gone = layout.panes
        .flatMap((pane) => pane.tabs)
        .filter((tab) => !action.isKept(tab));
      return gone.reduce(
        (current, tab) =>
          reduceLayout(current, { type: 'close', key: tabKey(tab) }),
        layout,
      );
    }
    case 'focus':
      return layout.focus === action.pane &&
        (!layout.zoom || layout.zoom === action.pane)
        ? layout
        : focusPane(layout, action.pane);
    case 'split': {
      // 탭이 여럿이면 보던 탭을 새 칸으로 옮기고, 하나뿐이면 무엇을 열지 고르게 빈 칸을 둔다.
      const pane = findPane(layout, action.pane);
      const tab = activeTab(pane);
      const split = splitPane(layout, action);
      return tab && pane.tabs.length > 1
        ? moveTab(split, tab, split.focus)
        : split;
    }
    case 'drop': {
      const from = paneWith(layout, action.key);
      const tab = from?.tabs.find((item) => tabKey(item) === action.key);
      if (!from || !tab) {
        return layout;
      }
      const isSame = from.id === action.pane;
      if (action.zone === 'center') {
        return isSame ? layout : moveTab(layout, tab, action.pane);
      }
      if (isSame && from.tabs.length < 2) {
        return layout;
      }
      const split = splitPane(layout, {
        pane: action.pane,
        direction:
          action.zone === 'left' || action.zone === 'right' ? 'row' : 'column',
        isBefore: action.zone === 'left' || action.zone === 'top',
      });
      return moveTab(split, tab, split.focus);
    }
    case 'close-pane': {
      if (layout.panes.length < 2) {
        return layout;
      }
      const at = layout.panes.findIndex((pane) => pane.id === action.pane);
      const closed = findPane(layout, action.pane);
      const near = layout.panes[at === 0 ? 1 : at - 1];
      const moved = updatePane(layout, {
        ...near,
        tabs: [...near.tabs, ...closed.tabs],
        active: near.active ?? closed.active,
      });
      return focusPane(dropPane(moved, closed.id), near.id);
    }
    case 'zoom':
      return {
        ...layout,
        zoom: action.pane,
        focus: action.pane ?? layout.focus,
      };
    case 'resize': {
      const ratio = Math.min(0.75, Math.max(0.25, action.ratio));
      const resize = (node: LayoutNode): LayoutNode =>
        node.type === 'pane'
          ? node
          : node.id === action.split
            ? { ...node, ratio }
            : {
                ...node,
                first: resize(node.first),
                second: resize(node.second),
              };
      return { ...layout, root: resize(layout.root) };
    }
    default:
      throw new Error(`처리하지 않은 동작: ${action satisfies never}`);
  }
}

const tabSchema: z.ZodType<Tab> = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('start'), id: z.string(), tree: z.string() }),
  z.object({
    kind: z.enum([
      'session',
      'file',
      'terminal',
      'problem',
      'change',
      'merge',
      'preview',
    ]),
    id: z.string(),
  }),
]);
const nodeSchema: z.ZodType<LayoutNode> = z.lazy(() =>
  z.discriminatedUnion('type', [
    z.object({ type: z.literal('pane'), id: z.string() }),
    z.object({
      type: z.literal('split'),
      id: z.string(),
      direction: z.enum(['row', 'column']),
      ratio: z.number().min(0.25).max(0.75),
      first: nodeSchema,
      second: nodeSchema,
    }),
  ]),
);
const layoutSchema: z.ZodType<Layout> = z.object({
  root: nodeSchema,
  panes: z
    .array(
      z.object({
        id: z.string(),
        tabs: z.array(tabSchema),
        active: z.string().nullable(),
      }),
    )
    .min(1),
  focus: z.string(),
  zoom: z.string().nullable(),
  nextId: z.int(),
});

/** 새로고침하기 전의 배치를 되살린다. 모양이 맞지 않으면 처음 배치로 연다. */
export function parseLayout(stored: string | null): Layout | null {
  if (!stored) {
    return null;
  }
  try {
    const { data } = layoutSchema.safeParse(JSON.parse(stored));
    if (!data) {
      return null;
    }
    const placed = [...placePanes({ ...data, zoom: null }).panes.keys()];
    const ids = data.panes.map((pane) => pane.id);
    const isWhole =
      placed.length === ids.length &&
      placed.every((id) => ids.includes(id)) &&
      ids.includes(data.focus) &&
      (data.zoom === null || ids.includes(data.zoom));
    return isWhole ? data : null;
  } catch {
    return null;
  }
}

export interface Gutter {
  readonly id: string;
  readonly direction: Direction;
  readonly ratio: number;
  /** 이 경계로 나뉜 두 칸을 합친 자리. 0~1이다. */
  readonly area: Rect;
}

/**
 * 칸의 자리를 가운데 전체에 대한 비율(0~1)로 구한다.
 * 나무 모양 그대로 그리면 나눌 때마다 화면이 새로 만들어져 스크롤과 터미널을 잃으므로, 칸을 나란히 두고 자리만 바꾼다.
 */
export function placePanes(layout: Layout): {
  readonly panes: ReadonlyMap<string, Rect>;
  readonly gutters: readonly Gutter[];
} {
  const panes = new Map<string, Rect>();
  const gutters: Gutter[] = [];
  const visit = (node: LayoutNode, area: Rect): void => {
    if (node.type === 'pane') {
      panes.set(node.id, area);
      return;
    }
    const { id, direction, ratio } = node;
    gutters.push({ id, direction, ratio, area });
    if (direction === 'row') {
      const width = area.width * ratio;
      visit(node.first, { ...area, width });
      visit(node.second, {
        ...area,
        left: area.left + width,
        width: area.width - width,
      });
    } else {
      const height = area.height * ratio;
      visit(node.first, { ...area, height });
      visit(node.second, {
        ...area,
        top: area.top + height,
        height: area.height - height,
      });
    }
  };
  const whole: Rect = { left: 0, top: 0, width: 1, height: 1 };
  if (layout.zoom) {
    panes.set(layout.zoom, whole);
  } else {
    visit(layout.root, whole);
  }
  return { panes, gutters };
}
