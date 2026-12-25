'use client';

import { useState } from 'react';
import { Button } from '../ui/button';

const CHOICES = ['비슷했어요', '보통이에요', '달랐어요'];

// 문제 평가 API가 생기면 고른 답을 보낸다.
export function RealismQuestion() {
  const [choice, setChoice] = useState<string | null>(null);
  return (
    <div
      role="group"
      aria-labelledby="realism-title"
      className="flex flex-wrap items-center gap-x-[18px] gap-y-2.5 rounded-panel bg-soft px-[18px] py-3.5"
    >
      <h2 id="realism-title" className="label-field">
        이 문제는 실무와 비슷했나요?
      </h2>
      <div className="flex flex-wrap gap-2">
        {CHOICES.map((label) => (
          <Button
            key={label}
            size="small"
            variant={label === choice ? 'subtle' : 'secondary'}
            aria-pressed={label === choice}
            onClick={() => setChoice(label)}
          >
            {label}
          </Button>
        ))}
      </div>
      <p role="status" className="text-cell">
        {choice && '답해 주셔서 고맙습니다.'}
      </p>
    </div>
  );
}
