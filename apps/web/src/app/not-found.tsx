import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import SiteNotFound from './(site)/not-found';
import { sampleAccount, sampleAlerts } from './sample-account';

export default function NotFound() {
  return (
    <>
      <SiteHeader account={sampleAccount} alerts={sampleAlerts} />
      <SiteNotFound />
      <SiteFooter />
    </>
  );
}
