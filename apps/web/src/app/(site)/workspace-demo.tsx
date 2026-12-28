'use client';

import dynamic from 'next/dynamic';
import { useInView, useReducedMotion } from 'motion/react';
import { useRef } from 'react';
import styles from './workspace-demo.module.css';

const Replay = dynamic(
  () => import('./_intro/replay').then((module) => module.Replay),
  { ssr: false },
);

export function WorkspaceDemo() {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref, { amount: 0.35 });
  const reduced = useReducedMotion();
  return (
    <div id="practice-demo" ref={ref} className={styles.demo}>
      <Replay name="지우" reduced={Boolean(reduced)} visible={visible} />
    </div>
  );
}
