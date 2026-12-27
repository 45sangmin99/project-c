import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { ProctoringRuntime } from '@/components/proctoring/proctoring-runtime';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';
import './globals.css';

const pretendard = localFont({
  src: './fonts/pretendard-variable.woff2',
  weight: '45 920',
  display: 'swap',
  variable: '--font-pretendard',
});

export const metadata: Metadata = {
  title: { default: 'Sphinx', template: '%s · Sphinx' },
  description: '요구사항을 알아내는 것부터 평가하는 AI 코딩 연습장',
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
