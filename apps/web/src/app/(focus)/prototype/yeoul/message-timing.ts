import { cubicBezier } from 'motion';
import { WINDOW_EASE } from '../../../../components/solver/mac-desktop/motion-timing';

const ease = cubicBezier(...WINDOW_EASE);
export const FADE_MS = 400;
const MAX_DELAY_MS = 2400;
const graphemes =
  typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('ko', { granularity: 'grapheme' })
    : null;

interface Phrase {
  readonly text: string;
  readonly at: number;
}

// 보통은 어절을 묶고, 공백 없는 긴 문자열만 글자 경계에서 나눈다.
function* words(text: string, size: number) {
  for (const [word] of text.matchAll(/\S+\s*|\s+/gu)) {
    if (!graphemes || word.length < size * 2) {
      yield word;
      continue;
    }
    let part = '';
    for (const { segment } of graphemes.segment(word)) {
      part += segment;
      if (part.length >= size) {
        yield part;
        part = '';
      }
    }
    if (part) yield part;
  }
}

function pauseAfter(text: string) {
  if (text.includes('\n')) return 178;
  if (/[.!?。…！？]["'”’)]?\s*$/u.test(text)) return 130;
  if (/[,，:]\s*$/u.test(text)) return 48;
  return 0;
}

export function planMessage(text: string) {
  const size = Math.max(13, Math.ceil(text.length / 40));
  const minimum = Math.ceil(text.length / 120);
  const phrases: Phrase[] = [];
  let part = '';
  let at = 0;
  function append() {
    if (!part) return;
    phrases.push({ text: part, at });
    // 짧은 어절은 이어 읽고 문장 끝에서 한 박자 더 쉰다.
    at +=
      36 +
      Math.min(145, Math.round(part.trim().length * 11.5)) +
      pauseAfter(part);
    part = '';
  }
  for (const word of words(text, size)) {
    if (part.length + word.trimEnd().length > size) append();
    part += word;
    if (part.length >= minimum && pauseAfter(word)) append();
  }
  append();

  // 긴 자료를 한 번에 받더라도 마지막 문장이 지나치게 늦게 나오지 않게 한다.
  const last = phrases.at(-1)?.at ?? 0;
  const factor = last > MAX_DELAY_MS ? MAX_DELAY_MS / last : 1;
  return {
    phrases: phrases.map(({ text, at }) => ({
      text,
      at: Math.round(at * factor),
    })),
    duration: Math.min(last, MAX_DELAY_MS) + FADE_MS,
  };
}

export function phraseOpacity(elapsedMs: number, at: number) {
  const progress = Math.min(1, Math.max(0, (elapsedMs - at) / FADE_MS));
  return ease(progress);
}
