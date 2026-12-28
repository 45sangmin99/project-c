import { IconBrandGithub, IconBrandGoogle } from '@tabler/icons-react';
import type { Provider } from '@/lib/server/identity-config';
import { Button } from '../ui/button';
import { Icon } from '../ui/icon';

const PROVIDERS = {
  google: { label: 'Google', icon: IconBrandGoogle },
  github: { label: 'GitHub', icon: IconBrandGithub },
};

interface SocialLoginProps {
  readonly providers: readonly Provider[];
  /** 로컬 개발에서만 true다. */
  readonly hasDevLogin: boolean;
  readonly nextHref: string;
  readonly hasError: boolean;
  readonly isPreparing: boolean;
}

export function SocialLogin({
  providers,
  hasDevLogin,
  nextHref,
  hasError,
  isPreparing,
}: SocialLoginProps) {
  return (
    <section
      className="mx-auto grid max-w-[420px] gap-7"
      aria-labelledby="login-title"
    >
      <div>
        <h1 className="title-page" id="login-title">
          Sphinx 로그인
        </h1>
        <p className="mt-2">
          {isPreparing
            ? '로그인하면 응시 준비로 이어집니다. 제한 시간은 아직 흐르지 않습니다.'
            : nextHref === '/connections'
              ? '로그인하면 AI 도구 연결 화면으로 돌아갑니다.'
              : '처음 로그인하면 Sphinx 계정이 만들어집니다.'}
        </p>
      </div>
      <div className="grid gap-3 empty:hidden">
        {hasError && (
          <p role="alert" className="text-cell text-(--chat-error)">
            로그인을 완료하지 못했습니다. 계정을 확인하고 다시 시도해 주세요.
          </p>
        )}
        {providers.map((provider) => {
          const { label, icon } = PROVIDERS[provider];
          return (
            <form
              key={provider}
              method="post"
              action={
                '/api/auth/login/' +
                provider +
                '?returnTo=' +
                encodeURIComponent(nextHref)
              }
            >
              <Button
                type="submit"
                variant="secondary"
                size="large"
                className="w-full"
              >
                <Icon icon={icon} size={20} /> {label}로 계속하기
              </Button>
            </form>
          );
        })}
        {providers.length > 1 && (
          <p className="text-cell text-muted">
            Google과 GitHub는 별도 계정입니다. 이전에 사용한 방법으로 로그인해
            주세요.
          </p>
        )}
      </div>
      {hasDevLogin && <DevLogin nextHref={nextHref} />}
      <div className="border-t border-line pt-5">
        <h2 className="label-field">AI 도구에는 따로 로그인합니다</h2>
        <p className="text-cell mt-1.5">
          Sphinx 로그인 후 프로필의 AI 도구 연결 메뉴에서 사용할 도구에 본인
          계정으로 로그인해 주세요.
        </p>
      </div>
    </section>
  );
}

const DEV_ACCOUNTS = [
  { role: 'applicant', label: '지원자' },
  { role: 'company', label: '담당자' },
  { role: 'admin', label: '관리자' },
];

interface DevLoginProps {
  readonly nextHref: string;
}

/** 소셜 로그인 키가 없는 팀원도 로컬에서 응시와 담당자 화면을 열 수 있게 한다. */
function DevLogin({ nextHref }: DevLoginProps) {
  return (
    <div className="border-t border-line pt-5">
      <h2 className="label-field">개발용 계정으로 로그인</h2>
      <p className="text-cell mt-1.5 mb-3">
        npm run dev로 켠 로컬 서버에서만 보입니다.
      </p>
      <div className="grid grid-cols-3 gap-3">
        {DEV_ACCOUNTS.map(({ role, label }) => (
          <form
            key={role}
            method="post"
            action={`/api/auth/login/dev?${new URLSearchParams({ as: role, returnTo: nextHref })}`}
          >
            <Button type="submit" className="w-full">
              {label}
            </Button>
          </form>
        ))}
      </div>
    </div>
  );
}
