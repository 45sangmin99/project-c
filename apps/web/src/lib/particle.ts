const HANGUL_START = 0xac00;
const HANGUL_END = 0xd7a3;
const FINAL_CONSONANT_COUNT = 28;

function endsWithConsonant(word: string): boolean {
  const code = word.charCodeAt(word.length - 1);
  return (
    code >= HANGUL_START &&
    code <= HANGUL_END &&
    (code - HANGUL_START) % FINAL_CONSONANT_COUNT !== 0
  );
}

/** 받침에 맞춰 “이”나 “가”를 붙인다. */
export function withSubjectParticle(word: string): string {
  return `${word}${endsWithConsonant(word) ? '이' : '가'}`;
}

/** 받침에 맞춰 “은”이나 “는”을 붙인다. */
export function withTopicParticle(word: string): string {
  return `${word}${endsWithConsonant(word) ? '은' : '는'}`;
}
