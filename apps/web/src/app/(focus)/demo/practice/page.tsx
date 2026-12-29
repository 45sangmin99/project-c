import { connection } from 'next/server';
import { Rehearsal } from './rehearsal';

export const metadata = {
  title: '수강신청 문제 시연',
  robots: { index: false },
};

export default async function RehearsalPage() {
  await connection();
  return <Rehearsal />;
}
