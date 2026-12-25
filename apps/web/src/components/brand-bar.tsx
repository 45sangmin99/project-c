import { BrandLink } from './brand-link';

/** 메뉴를 두지 않는 화면의 머리글 */
export function BrandBar() {
  return (
    <header className="border-b border-line bg-surface">
      <div className="container flex min-h-16 items-center">
        <BrandLink />
      </div>
    </header>
  );
}
