import { chooseWallpaper } from '../yeoul/wallpaper';
import type { Metadata, Viewport } from 'next';
import { Onboarding } from './onboarding';
import '../yeoul/yeoul.css';
import './onboarding.css';

export const viewport: Viewport = {
  interactiveWidget: 'resizes-content',
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: '시험장 입장 · AI 백준',
};

export default async function YeoulOnboardingPage() {
  return <Onboarding wallpaper={await chooseWallpaper()} />;
}
