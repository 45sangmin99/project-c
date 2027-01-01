import type { ReactNode } from 'react';
import { GuestProvider } from '@/components/account/guest-view';
import { isGuest } from '@/lib/server/dev-access';
import { SiteAssistant } from '@/components/assistant/site-assistant';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { sampleAccount, sampleAlerts } from '../sample-account';
import { FooterSlot } from './footer-slot';
import './sphinx.css';

interface SiteLayoutProps {
  readonly children: ReactNode;
}

/** 메뉴와 내 계정이 있는 화면. 로그인과 응시 화면은 (focus)에 둔다. */
export default async function SiteLayout({ children }: SiteLayoutProps) {
  const guest = await isGuest();
  return (
    <GuestProvider guest={guest}>
      <SiteHeader account={sampleAccount} alerts={sampleAlerts} />
      <FooterSlot footer={<SiteFooter />} assistant={<SiteAssistant />}>
        {children}
      </FooterSlot>
    </GuestProvider>
  );
}
