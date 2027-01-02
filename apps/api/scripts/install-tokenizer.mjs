import { mkdir, rename, writeFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { Tokenizer } from '@huggingface/tokenizers';

// 공개 사전 두 개만 내려받는다. 모델 가중치, 실행 코드, 인증 키는 사용하지 않는다.
const revision = 'cbb5887d8e04eb8f24b587f23e4947abb8f9bb9c';
const base =
  'https://huggingface.co/KRAFTON/Raon-1-mini/resolve/' + revision + '/';
const dir = new URL('../tokenizer/', import.meta.url);

async function download(name) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(base + name, {
        signal: AbortSignal.timeout(90_000),
      });
      if (!response.ok)
        throw new Error(name + ' 다운로드 실패 (HTTP ' + response.status + ')');
      const bytes = await response.bytes();
      return {
        name,
        bytes,
        data: JSON.parse(
          new TextDecoder('utf-8', { fatal: true }).decode(bytes),
        ),
      };
    } catch (error) {
      if (attempt === 3 || error instanceof SyntaxError) throw error;
      await wait(attempt * 1000);
    }
  }
}

const [vocab, config] = await Promise.all([
  download('tokenizer.json'),
  download('tokenizer_config.json'),
]);

// 잘못된 응답이나 호환되지 않는 사전으로 기존 파일을 교체하지 않는다.
const tokenizer = new Tokenizer(vocab.data, config.data);
const tokens = tokenizer.tokenize('물류센터 A 120건', {
  add_special_tokens: false,
});
if (!tokens.length) throw new Error('RAON 사전 검증 실패');

await mkdir(dir, { recursive: true });
for (const { name, bytes } of [vocab, config]) {
  const temporary = new URL(name + '.' + process.pid + '.tmp', dir);
  await writeFile(temporary, bytes, { mode: 0o644 });
  await rename(temporary, new URL(name, dir));
}
console.log('RAON 첨부 토큰 사전 설치 완료 (' + revision + ')');
