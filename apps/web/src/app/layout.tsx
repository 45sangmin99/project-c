import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { ProctoringRuntime } from '@/components/proctoring/proctoring-runtime';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';
import './globals.css';

const pretendard = localFont({
  src: './fonts/pretendard-variable.woff2',
  weight: '45 920',
  display: 'block',
  variable: '--font-pretendard',
});

export const metadata: Metadata = {
  title: { default: 'Sphinx', template: '%s · Sphinx' },
  description: '요구사항 파악부터 결과 검증까지 연습하는 AI 실무 문제집',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="ko" className={pretendard.variable}>
      <body>
        {children}
        {isProctoringEnabled() && <ProctoringRuntime />}
      </body>
    </html>
  );
}
