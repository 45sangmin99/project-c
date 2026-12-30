import createDOMPurify from 'dompurify';
import { THEME } from './surface-theme';

export const SURFACE_DOCUMENT = `<!doctype html>
<html lang="ko"><head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; object-src 'none'; connect-src 'none'">
<meta name="referrer" content="no-referrer">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>${THEME}</style>
</head><body></body></html>`;

const TAGS =
  `a article aside header footer main nav section div span p h1 h2 h3 h4 h5 h6
  ul ol li dl dt dd blockquote figure figcaption b strong i em small mark sub sup
  br wbr hr time code pre s u del ins abbr kbd samp bdi bdo
  table caption colgroup col thead tbody tfoot tr td th
  details summary button input label select option optgroup textarea progress meter output style
  svg g path circle rect ellipse line polyline polygon text tspan title desc`.split(
    /\s+/,
  );

const ATTRIBUTES = `id class style title lang dir role hidden
  data-click data-change data-input
  href open datetime colspan rowspan span scope start reversed
  type name value checked disabled selected readonly placeholder for label rows cols
  min max step maxlength minlength size multiple required
  viewbox preserveaspectratio width height d x y x1 y1 x2 y2 cx cy r rx ry dx dy
  points transform fill fill-rule fill-opacity opacity stroke stroke-width stroke-linecap
  stroke-linejoin stroke-dasharray stroke-dashoffset stroke-opacity text-anchor
  dominant-baseline font-size font-weight`.split(/\s+/);

const LINK = /^(?:job|problem|result|solve):[a-zA-Z0-9_-]{1,100}$/;
const INPUT_TYPES = new Set([
  'text',
  'search',
  'number',
  'date',
  'month',
  'week',
  'time',
  'datetime-local',
  'range',
  'radio',
  'checkbox',
  'button',
]);

function sanitizeSurface(doc: Document, html: string) {
  const view = doc.defaultView;
  if (!view) {
    throw new Error('Surface unavailable');
  }
  const purifier = createDOMPurify(view);
  if (!purifier.isSupported) {
    throw new Error('Surface sanitizer unavailable');
  }

  // template의 비활성 문서 안에서만 파싱·정화한다. 라이브 DOM에 원문이나
  // 재직렬화한 HTML을 넣으면 정화 전 리소스 로드 또는 재해석이 발생할 수 있다.
  const template = doc.createElement('template');
  template.innerHTML = html;
  const root = template.content.ownerDocument.createElement('div');
  root.append(template.content);
  purifier.sanitize(root, {
    IN_PLACE: true,
    ALLOWED_TAGS: TAGS,
    ALLOWED_ATTR: ATTRIBUTES,
    ALLOW_DATA_ATTR: false,
    // href는 마운트 전 전부 제거하고 앱 내부 식별자만 아래에서 복사한다.
    ADD_URI_SAFE_ATTR: ['href', 'data-click', 'data-change', 'data-input'],
  });

  for (const element of root.querySelectorAll('[href]')) {
    const href = element.getAttribute('href') ?? '';
    element.removeAttribute('href');
    if (element.localName === 'a' && LINK.test(href)) {
      element.removeAttribute('data-click');
      element.setAttribute('data-link', href);
      element.setAttribute('role', 'link');
      element.setAttribute('tabindex', '0');
    }
  }
  for (const input of root.querySelectorAll('input')) {
    if (!INPUT_TYPES.has(input.type)) {
      input.remove();
      continue;
    }
    input.autocomplete = 'off';
  }
  for (const button of root.querySelectorAll('button')) {
    button.type = 'button';
  }
  for (const element of root.querySelectorAll('[data-click]')) {
    if (!element.matches('button, input, select, textarea, summary')) {
      element.setAttribute('tabindex', '0');
      if (!element.hasAttribute('role')) {
        element.setAttribute('role', 'button');
      }
    }
  }
  return root;
}

function indexElements(root: HTMLElement) {
  const counts = new Map<string, number>();
  const elements = new Map<string, Element>();
  for (const element of root.querySelectorAll('*')) {
    const key = JSON.stringify([
      element.localName,
      element.id,
      element.getAttribute('name'),
      element.getAttribute('data-link'),
      element.getAttribute('data-click'),
      element.getAttribute('data-input'),
      element.getAttribute('data-change'),
      element.localName === 'details'
        ? element.querySelector('summary')?.textContent
        : null,
    ]);
    const index = counts.get(key) ?? 0;
    counts.set(key, index + 1);
    elements.set(key + index, element);
  }
  return elements;
}

export function paintSurface(doc: Document, html: string): void {
  const root = sanitizeSurface(doc, html);
  const next = indexElements(root);
  const view = doc.defaultView;
  if (!view) {
    return;
  }
  const restore: (() => void)[] = [];
  for (const [key, previous] of indexElements(doc.body)) {
    const element = next.get(key);
    if (!element) {
      continue;
    }
    if (element.localName === 'details') {
      element.toggleAttribute('open', previous.hasAttribute('open'));
    }
    if (previous === doc.activeElement && element instanceof view.HTMLElement) {
      restore.push(() => element.focus({ preventScroll: true }));
      if (
        (previous instanceof view.HTMLInputElement &&
          element instanceof view.HTMLInputElement) ||
        (previous instanceof view.HTMLTextAreaElement &&
          element instanceof view.HTMLTextAreaElement)
      ) {
        const { selectionStart, selectionEnd, selectionDirection } = previous;
        if (
          selectionStart !== null &&
          selectionEnd !== null &&
          element.selectionStart !== null
        ) {
          restore.push(() =>
            element.setSelectionRange(
              selectionStart,
              selectionEnd,
              selectionDirection ?? 'none',
            ),
          );
        }
      }
    }
    const { scrollLeft, scrollTop } = previous;
    if (scrollLeft || scrollTop) {
      restore.push(() =>
        element.scrollTo({
          left: scrollLeft,
          top: scrollTop,
          behavior: 'instant',
        }),
      );
    }
  }
  const { scrollX, scrollY } = view;
  doc.body.replaceChildren(...root.childNodes);
  for (const apply of restore) {
    apply();
  }
  view.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' });
}
