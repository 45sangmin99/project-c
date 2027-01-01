import { highlight, type TokenKind } from './highlight';

const colors: Readonly<Record<TokenKind, string | undefined>> = {
  plain: undefined,
  comment: 'text-(--ade-comment)',
  string: 'text-(--ade-string)',
  keyword: 'text-(--ade-keyword)',
  number: 'text-(--ade-number)',
  call: 'text-(--ade-call)',
};

interface CodeTextProps {
  readonly text: string;
  readonly language: string;
}

export function CodeText({ text, language }: CodeTextProps) {
  return highlight(text, language).map((token, index) =>
    token.kind === 'plain' ? (
      token.text
    ) : (
      <span key={index} className={colors[token.kind]}>
        {token.text}
      </span>
    ),
  );
}
