import type { Provider } from '@/lib/server/identity-config';
import { joinClassNames } from '@/lib/class-names';

/**
 * 로고는 각 회사가 배포하는 파일이다. 색과 모양을 바꾸거나 Tabler 아이콘으로 대신하지 않는다.
 * - Google: 정해진 색의 로고를 흰 바탕에 둔다. 배경, 테두리, 글자색도 규정에 있다.
 *   https://developers.google.com/identity/branding-guidelines
 * - GitHub: https://brand.github.com/foundations/logo
 */
const BRANDS: Readonly<
  Record<Provider, { readonly label: string; readonly logo: string }>
> = {
  google: { label: 'Google로 계속하기', logo: '/brands/google.png' },
  github: { label: 'GitHub로 계속하기', logo: '/brands/github.svg' },
};

interface SocialLoginButtonProps {
  readonly provider: Provider;
}

/** 두 버튼의 크기와 색을 같게 해 한쪽이 더 눈에 띄지 않게 한다. */
export function SocialLoginButton({ provider }: SocialLoginButtonProps) {
  const { label, logo } = BRANDS[provider];
  return (
    <button
      type="submit"
      className={joinClassNames(
        'flex min-h-control-lg w-full items-center justify-center gap-2.5 rounded-control px-5 py-2.5',
        'border border-[#747775] bg-[#ffffff] text-[0.9375rem] leading-[1.4] font-[590] text-[#1f1f1f]',
        'hover:border-[#1f1f1f]',
      )}
    >
      <img
        src={logo}
        alt=""
        width={20}
        height={20}
        className="shrink-0 object-contain"
      />
      {label}
    </button>
  );
}
