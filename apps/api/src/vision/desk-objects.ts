import type { ObjectDescription } from './object-detector.js';

export type DeskObject =
  'phone' | 'book' | 'sticky-note' | 'earphones' | 'smartwatch' | 'tablet';

/** 시험 전에 치워야 하는 물건. 이 문구로 정확도를 쟀으므로 바꾸면 다시 잰다. */
export const deskObjects: readonly ObjectDescription<DeskObject>[] = [
  { name: 'phone', texts: ['cell phone', 'smartphone'] },
  { name: 'book', texts: ['book', 'notebook'] },
  { name: 'sticky-note', texts: ['sticky note', 'memo pad'] },
  {
    name: 'earphones',
    texts: ['earphones', 'earbuds', 'wireless earbuds case'],
  },
  { name: 'smartwatch', texts: ['smartwatch', 'fitness tracker'] },
  { name: 'tablet', texts: ['tablet computer', 'ipad'] },
];
