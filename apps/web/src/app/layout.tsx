import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'AI 백준',
  description: '요구사항을 알아내는 것부터 평가하는 AI 코딩 연습장',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
