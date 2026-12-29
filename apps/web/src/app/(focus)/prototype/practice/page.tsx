import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { PracticeDemo } from './practice-demo';

export const metadata = { title: '응시 데모', robots: { index: false } };

export default async function PracticeDemoPage() {
  if (process.env.NODE_ENV !== 'development') {
    notFound();
  }
  await connection();
  return <PracticeDemo />;
}
