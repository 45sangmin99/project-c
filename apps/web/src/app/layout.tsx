import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { LearnerProvider } from '@/session';
import { Header } from '@/common';
import './globals.css';
import './assessment.css';
import './mobile.css';

const pretendard = localFont({
  src: '../../../../assets/PretendardVariable.woff2',
  weight: '100 900',
  display: 'swap',
});
export const metadata: Metadata = {
  title: 'AI 백준',
  description: '나에게 필요한 역량을 실전 문제로 연습하세요.',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="ko">
      <body className={pretendard.className}>
        <LearnerProvider>
          <Header />
          <main className="wrap">{children}</main>
        </LearnerProvider>
      </body>
    </html>
  );
}
