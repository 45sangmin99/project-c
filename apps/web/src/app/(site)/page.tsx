import { ReplayLanding } from './_landing/replay-landing';

export const metadata = {
  title: 'Sphinx',
  description: 'AI와 함께 실무 문제를 풀고, 기술·의도·인지 역량을 확인하세요.',
};

export default function Home() {
  return <ReplayLanding />;
}
