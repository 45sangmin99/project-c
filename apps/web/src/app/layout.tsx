import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'AI 백준 | AI 활용 역량평가 연습',
  description:
    '담당자에게 질문하고 실무 자료를 분석하며 AI 활용 역량평가를 준비하세요.',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
