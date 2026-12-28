'use client';

import { IconPlayerPause, IconPlayerPlay } from '@tabler/icons-react';
import { type ReactNode, useState } from 'react';
import { Icon } from '@/components/ui/icon';

export function CompanyStrip({ children }: { readonly children: ReactNode }) {
  const [playing, setPlaying] = useState(true);
  return (
    <section
      className="border-t border-line bg-on-fill pt-5 pb-4 text-center"
      aria-labelledby="company-title"
    >
      <h2 id="company-title" className="label-field mb-3 text-muted">
        채용에서 AI 활용 역량을 평가한 기업들
      </h2>
      <div className="container flex items-center gap-2">
        <div className="home-company-window min-w-0 flex-1 overflow-hidden text-[clamp(0.6875rem,1.1vw,0.8125rem)]">
          <div
            className="home-company-track"
            style={{ animationPlayState: playing ? 'running' : 'paused' }}
          >
            {children}
          </div>
        </div>
        <button
          className="home-play text-muted"
          type="button"
          aria-label={playing ? '기업 로고 일시정지' : '기업 로고 재생'}
          onClick={() => setPlaying(!playing)}
        >
          <Icon icon={playing ? IconPlayerPause : IconPlayerPlay} size={20} />
        </button>
      </div>
    </section>
  );
}
