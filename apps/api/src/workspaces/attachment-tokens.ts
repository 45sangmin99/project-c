import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

export const ATTACHMENT_TOKEN_LIMIT = 20_000;

type TextCounter = (attachments: readonly { text: string }[]) => number;
type Tokenizer = {
  tokenize(text: string, options: { add_special_tokens: false }): string[];
};

function loadRaonTokenizer(): Tokenizer {
  const require = createRequire(import.meta.url);
  const {
    Tokenizer,
  }: {
    Tokenizer: new (definition: unknown, config: unknown) => Tokenizer;
  } = require('@huggingface/tokenizers');
  const read = (file: string): unknown =>
    JSON.parse(
      readFileSync(new URL('../../tokenizer/' + file, import.meta.url), 'utf8'),
    );
  return new Tokenizer(read('tokenizer.json'), read('tokenizer_config.json'));
}

export function createAttachmentTokenCounter(
  load: () => Tokenizer,
): TextCounter {
  let tokenizer: Tokenizer | undefined;
  return (attachments) => {
    let total = 0;
    try {
      for (const { text } of attachments) {
        if (!text) continue;
        // 첫 첨부에서만 사전을 읽는다. 질문과 대화 이력은 파일 한도에 포함하지 않는다.
        tokenizer ??= load();
        total += tokenizer.tokenize(text, { add_special_tokens: false }).length;
      }
    } catch {
      // 사전이 없을 때 글자 수 추정으로 한도를 우회하지 않는다.
      throw new Error('ATTACHMENT_TOKENIZER_UNAVAILABLE');
    }
    return total;
  };
}

export const countAttachmentTokens =
  createAttachmentTokenCounter(loadRaonTokenizer);
