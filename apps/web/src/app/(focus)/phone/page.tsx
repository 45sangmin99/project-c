import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { PhoneScreen } from '@/components/proctoring/phone/phone-screen';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';

export const metadata: Metadata = {
  title: '휴대폰 연결 · AI 백준',
  robots: { index: false },
};

export default async function PhonePage() {
  await connection();
  if (!isProctoringEnabled()) {
    notFound();
  }
  return <PhoneScreen />;
}
