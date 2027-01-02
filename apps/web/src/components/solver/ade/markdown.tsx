import Markdown, { type MarkdownToJSX, RuleType } from 'markdown-to-jsx';
import type { ReactNode } from 'react';
import { useTreeFiles } from './ade-context';
import { CodeText } from './code-text';
import { FileIcon } from './file-icon';

function textOf(children: ReactNode): string {
  return typeof children === 'string' || typeof children === 'number'
    ? String(children)
    : Array.isArray(children)
      ? children.map(textOf).join('')
      : '';
}

/** 글 속의 경로가 작업 폴더에 있으면 누를 수 있게 한다. */
function InlineCode({ children }: { readonly children?: ReactNode }) {
  const { list, open } = useTreeFiles();
  const text = textOf(children);
  if (list.some((file) => file.path === text)) {
    return (
      <button
        type="button"
        onClick={() => open(text, true)}
        className="mx-0.5 inline-flex max-w-full items-center gap-1 align-bottom text-(--ade-blue) hover:underline"
      >
        <FileIcon path={text} />
        <span className="truncate">{text}</span>
      </button>
    );
  }
  return <StaticCode>{children}</StaticCode>;
}
function StaticCode({ children }: { readonly children?: ReactNode }) {
  return (
    <code className="rounded-[5px] bg-(--ade-raise) px-1.25 py-px font-mono text-[0.92em] tracking-normal">
      {children}
    </code>
  );
}

function CodeBlock({
  text,
  lang,
}: {
  readonly text: string;
  readonly lang?: string;
}) {
  return (
    <pre className="my-2.5 overflow-x-auto rounded-[10px] bg-(--ade-raise) px-3.5 py-2.5 font-mono text-(length:--ade-mono) leading-(--ade-mono-line) tracking-normal">
      <code>
        <CodeText text={text} language={lang ?? ''} />
      </code>
    </pre>
  );
}

/** 풀이 화면을 떠나지 않도록 링크는 주소와 함께 글로 보인다. */
function PlainLink({
  href,
  children,
}: {
  readonly href?: string;
  readonly children?: ReactNode;
}) {
  const label = textOf(children);
  return (
    <span>
      {children}
      {href && href !== label && (
        <span className="text-(--ade-muted)"> ({href})</span>
      )}
    </span>
  );
}

const options: MarkdownToJSX.Options = {
  forceBlock: true,
  disableParsingRawHTML: true,
  overrides: {
    a: PlainLink,
    code: InlineCode,
    img: ({ alt }: { readonly alt?: string }) => alt ?? null,
  },
  renderRule(next, node, _renderChildren, state) {
    return node.type === RuleType.codeBlock ? (
      <CodeBlock key={state.key} text={node.text} lang={node.lang} />
    ) : (
      next()
    );
  },
};

const prose =
  '[&_h1]:mt-4 [&_h1]:mb-1.5 [&_h1]:text-(length:--ade-title) [&_h1]:font-bold [&_h2]:mt-4 [&_h2]:mb-1.5 [&_h2]:text-(length:--ade-xl) [&_h2]:font-bold [&_h3]:mt-3.5 [&_h3]:mb-1 [&_h3]:font-semibold [&_h1,&_h2,&_h3]:text-(--ade-ink) [&_p]:my-2 [&_ul]:my-2 [&_ol]:my-2 [&_li]:my-1 [&_ul]:list-disc [&_ol]:list-decimal [&_ul,&_ol]:pl-5 [&_strong]:font-semibold [&_hr]:my-4 [&_hr]:border-(--ade-line) [&_blockquote]:border-l-2 [&_blockquote]:border-(--ade-line-strong) [&_blockquote]:pl-3 [&_blockquote]:text-(--ade-muted) [&_table]:my-2.5 [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto [&_table]:border-collapse [&_th,&_td]:border [&_th,&_td]:border-(--ade-line) [&_th,&_td]:px-2.5 [&_th,&_td]:py-1 [&_th]:bg-(--ade-raise) [&_th]:text-left [&_th]:font-medium [&>:first-child]:mt-0 [&>:last-child]:mb-0 [&>div>:first-child]:mt-0 [&>div>:last-child]:mb-0';

const readOptions = {
  ...options,
  overrides: { ...options.overrides, code: StaticCode },
};
export function MarkdownText({
  text,
  readOnly = false,
}: {
  readonly text: string;
  readonly readOnly?: boolean;
}) {
  return (
    <div className={prose}>
      <Markdown options={readOnly ? readOptions : options}>{text}</Markdown>
    </div>
  );
}
