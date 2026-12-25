import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Gallery } from './gallery';

export const metadata: Metadata = { title: '컴포넌트 · AI 백준' };

/** 개발할 때만 열리는 화면. 공통 컴포넌트를 예시 값으로 모아 보여 준다. */
export default function ComponentsPage() {
  if (process.env.NODE_ENV === 'production') {
    notFound();
  }
  return <Gallery />;
}
