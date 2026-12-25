import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import './tokens.css';
import './globals.css';

const pretendard = localFont({
  src: './fonts/pretendard-variable.woff2',
  weight: '45 920',
  display: 'swap',
  variable: '--font-pretendard',
});

export const metadata: Metadata = {
  title: 'AI 백준',
  description: '요구사항을 알아내는 것부터 평가하는 AI 코딩 연습장',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="ko" className={pretendard.variable}>
      <body>
        <SiteHeader />
        {children}
        <SiteFooter />
      </body>
    </html>
  );
}
