import { access } from 'node:fs/promises';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { PracticeDemo } from './practice-demo';

export const metadata = { title: '응시 데모', robots: { index: false } };

export default async function PracticeDemoPage() {
  if (process.env.NODE_ENV !== 'development') {
    notFound();
  }
  await connection();
  const hasReplay = await access('.local/review-m12.json').then(
    () => true,
    () => false,
  );
  return <PracticeDemo hasReplay={hasReplay} />;
}
