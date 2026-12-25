import { Market } from './market';
export default async function MarketPage({
  searchParams,
}: PageProps<'/market'>) {
  const { q } = await searchParams;
  const query = typeof q === 'string' ? q.slice(0, 180) : '';
  return <Market key={query} query={query} />;
}
