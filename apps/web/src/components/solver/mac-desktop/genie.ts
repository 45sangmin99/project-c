import { animate, cubicBezier, motionValue } from 'motion';
import { WINDOW_EASE, WINDOW_TIMING } from './motion-timing';

// 조각마다 창 전체가 복제된다. 여러 창을 함께 접을 때는 복제량을 제한한다.
export function stripCount(windowCount: number): number {
  return Math.max(1, Math.min(5, Math.floor(10 / windowCount)));
}

// 방향을 바꾸면 남은 거리만큼 시간을 줄이고 베지어 시작 접선에 현재 속도를 이어 준다.
export function foldTransition(
  from: number,
  expand: boolean,
  velocity: number,
): { duration: number; ease: ReturnType<typeof cubicBezier> } {
  const distance = (expand ? 1 : 0) - from;
  const duration =
    (expand ? WINDOW_TIMING.open : WINDOW_TIMING.minimize) *
    Math.sqrt(Math.abs(distance));
  const [x1, , x2, y2] = WINDOW_EASE;
  const control = Math.max(0, Math.min(1, from + velocity * duration * x1));
  const y1 = distance ? (control - from) / distance : 0;
  return { duration, ease: cubicBezier(x1, y1, x2, y2) };
}

type Bounds = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;

interface Fold {
  readonly stop: () => void;
  readonly frame: HTMLElement;
  readonly redirect: (opening: boolean) => void;
}

// 위쪽과 아래쪽의 진행률을 다르게 두어 열릴 때는 윗변이, 접힐 때는 아랫변이 먼저 움직인다.
export function genieEdge(
  icon: Bounds,
  frame: Bounds,
  progress: number,
  row: number,
): { left: number; top: number; width: number } {
  const lag = 0.86 * progress * Math.max(0, 1 - progress);
  const head = progress + lag;
  const tail = progress - lag;
  const curve = row * row * (3 - 2 * row);
  const spread = head + (tail - head) * curve;
  const center = icon.left + icon.width / 2;
  const middle = center + (frame.left + frame.width / 2 - center) * spread;
  const width = icon.width * (1 - spread) + frame.width * spread;
  const y = icon.top + icon.height * 0.42;
  const top = y + (frame.top - y) * head;
  const bottom =
    y +
    icon.height * 0.25 +
    (frame.top + frame.height - y - icon.height * 0.25) * tail;
  return { left: middle - width / 2, top: top + (bottom - top) * row, width };
}

function makeStrips(
  frame: HTMLElement,
  rect: DOMRect,
  layer: HTMLElement,
  count: number,
) {
  const template = frame.cloneNode(true);
  if (!(template instanceof HTMLElement)) {
    throw new Error('창을 복제할 수 없습니다.');
  }
  template.removeAttribute('data-window');
  // 복제한 창에서 답변이 다시 시작되거나 아직 읽지 않은 글이 먼저 보이지 않게 한다.
  const incoming = '.yl-phrase, .yl-slack-reply, .yl-reply-action';
  const sources = frame.querySelectorAll(incoming);
  template.querySelectorAll<HTMLElement>(incoming).forEach((copy, i) => {
    const style = getComputedStyle(sources[i]);
    copy.style.opacity = style.opacity;
    copy.style.visibility = style.visibility;
  });
  template
    .querySelectorAll('[id]')
    .forEach((node) => node.removeAttribute('id'));
  Object.assign(template.style, {
    position: 'relative',
    width: rect.width + 'px',
    height: rect.height + 'px',
    left: 0,
    margin: 0,
    transform: 'none',
    translate: 'none',
    visibility: 'visible',
    boxShadow: 'none',
  });
  const height = rect.height / count;
  const strips = Array.from({ length: count }, (_, i) => {
    const strip = document.createElement('div');
    const copy = i === count - 1 ? template : template.cloneNode(true);
    strip.append(copy);
    Object.assign(strip.style, {
      width: rect.width + 'px',
      height: height + 'px',
    });
    if (copy instanceof HTMLElement) {
      copy.style.top = -height * i + 'px';
    }
    layer.append(strip);
    return strip;
  });
  // 채팅과 편집기의 스크롤 위치는 cloneNode로 복사되지 않는다.
  const selector = 'div, section, nav, aside, textarea, pre, ul, ol, article';
  const scrollers = frame.querySelectorAll(selector);
  const offsets = Array.from(scrollers, (node) => ({
    x: node.scrollLeft,
    y: node.scrollTop,
  }));
  frame.closest('[data-desktop]')?.append(layer);
  if (offsets.some(({ x, y }) => x || y)) {
    for (const strip of strips) {
      strip.firstElementChild?.querySelectorAll(selector).forEach((node, i) => {
        const { x, y } = offsets[i];
        if (x || y) {
          node.scrollLeft = x;
          node.scrollTop = y;
        }
      });
    }
  }
  return strips;
}

interface FoldOptions {
  readonly frame: HTMLElement;
  readonly origin: HTMLElement;
  readonly opening: boolean;
  readonly windowCount: number;
  readonly onFinish: () => void;
}

export function foldWindow({
  frame,
  origin,
  opening,
  windowCount,
  onFinish,
}: FoldOptions): Fold {
  const icon = origin.getBoundingClientRect();
  const rect = frame.getBoundingClientRect();
  const count = stripCount(windowCount);
  const height = rect.height / count;
  const layer = document.createElement('div');
  layer.className = 'yl-fold';
  layer.inert = true;
  layer.setAttribute('aria-hidden', 'true');
  frame.dataset.folding = 'true';
  const strips = makeStrips(frame, rect, layer, count);
  const progress = motionValue(opening ? 0 : 1);
  frame.style.opacity = '0';

  function draw(position: number) {
    const value = Math.max(0, Math.min(1, position));
    const lift = Math.sin(value * Math.PI) * Math.min(10, rect.height * 0.02);
    const press = Math.sin(Math.min(1, value * 2.5) * Math.PI) * 0.06;
    origin.style.scale = 1 + press + ' ' + (1 - press);
    layer.style.opacity = String(Math.min(1, value * 6));
    layer.style.transform = 'translateY(' + -lift + 'px)';
    let a = genieEdge(icon, rect, value, 0);
    for (let i = 0; i < strips.length; i++) {
      const b = genieEdge(icon, rect, value, (i + 1) / count);
      const ratio = a.width / b.width;
      const dx = ((b.left - a.left) * ratio) / height;
      const dy = ((b.top - a.top + 0.6) * ratio) / height;
      strips[i].style.transform =
        `translate3d(${a.left}px,${a.top}px,0) matrix3d(${a.width / rect.width},0,0,0,${dx},${dy},0,${(ratio - 1) / height},0,0,1,0,0,0,0,1)`;
      a = b;
    }
  }
  function finish() {
    layer.remove();
    origin.style.removeProperty('scale');
    frame.style.removeProperty('opacity');
    delete frame.dataset.folding;
    onFinish();
  }

  // 같은 창을 다시 누르면 현재 모양과 속도를 유지한 채 목적지만 바꾼다.
  function redirect(expand: boolean) {
    const transition = foldTransition(
      progress.get(),
      expand,
      progress.getVelocity(),
    );
    if (!transition.duration) {
      progress.stop();
      finish();
      return;
    }
    animate(progress, expand ? 1 : 0, {
      type: 'tween',
      ...transition,
      onUpdate: draw,
      onComplete: finish,
    });
  }

  draw(progress.get());
  redirect(opening);
  return {
    frame,
    redirect,
    stop() {
      progress.stop();
      finish();
    },
  };
}
