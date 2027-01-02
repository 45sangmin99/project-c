'use client';

import type { ChoiceVerdict } from '@project-c/contracts';
import { BookOpenCheck, Check, ChevronDown, Lightbulb, X } from 'lucide-react';
import { useState } from 'react';
import s from './choice-review.module.css';

const labels = { correct: '정답', incorrect: '오답', blank: '미응답' };

export function ChoiceReview({ items }: { readonly items: ChoiceVerdict[] }) {
  const missed = items.filter((item) => item.verdict !== 'correct');
  const [onlyMissed, setOnlyMissed] = useState(missed.length > 0);
  const filter = items.length > 1 && missed.length > 0;
  const visible = filter && onlyMissed ? missed : items;
  return (
    <section className={s.card} aria-label="객관식 오답노트">
      <header>
        <h3>
          <BookOpenCheck size={21} aria-hidden />
          {missed.length ? '오답노트' : '객관식 해설'}
        </h3>
        {filter && (
          <div role="group" aria-label="문항 필터">
            <button
              type="button"
              aria-pressed={onlyMissed}
              onClick={() => setOnlyMissed(true)}
            >
              다시 볼 문제 {missed.length}
            </button>
            <button
              type="button"
              aria-pressed={!onlyMissed}
              onClick={() => setOnlyMissed(false)}
            >
              전체 {items.length}
            </button>
          </div>
        )}
      </header>
      {visible.map((item) => (
        <details
          key={item.number}
          open={item.verdict !== 'correct' && item.number === missed[0]?.number}
        >
          <summary>
            <b>{item.number}번</b>
            <span className={s.prompt}>{item.prompt}</span>
            <span className={s[item.verdict]}>{labels[item.verdict]}</span>
            <ChevronDown size={17} aria-hidden />
          </summary>
          <ol>
            {item.choices.map((option, i) => {
              const mine = item.selected === i + 1;
              const correct = item.correct === i + 1;
              return (
                <li
                  key={i}
                  className={correct ? s.right : mine ? s.wrong : undefined}
                >
                  <span>{i + 1}</span>
                  <span>{option}</span>
                  {correct ? (
                    <b>
                      <Check size={15} aria-hidden />
                      {mine ? '내 답 · 정답' : '정답'}
                    </b>
                  ) : mine ? (
                    <b>
                      <X size={15} aria-hidden />내 답
                    </b>
                  ) : null}
                </li>
              );
            })}
          </ol>
          <div className={s.note}>
            <h4>
              <Lightbulb size={17} aria-hidden />
              {item.verdict === 'incorrect' ? '왜 틀렸을까요?' : '풀이 해설'}
            </h4>
            <p>{item.explanation}</p>
          </div>
        </details>
      ))}
    </section>
  );
}
