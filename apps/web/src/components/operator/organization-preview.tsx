import type { OrganizationInput } from '@project-c/contracts';
import type { ReactNode } from 'react';

interface OrganizationPreviewProps {
  readonly values: OrganizationInput;
}

/** 적은 값이 응시 링크의 안내(InviteOverview, RecordingNotice)에 어떻게 나오는지 보여 준다. */
export function OrganizationPreview({ values }: OrganizationPreviewProps) {
  const name = values.name.trim() || '기업 이름';
  const contact = values.contact.trim() || '문의처';
  return (
    <section aria-labelledby="organization-preview">
      <h2 id="organization-preview" className="title-part">
        지원자에게 이렇게 보입니다
      </h2>
      <div className="mt-3 rounded-panel border border-ink px-6 pt-5 pb-6">
        <p className="text-caption">응시 링크의 안내</p>
        <p className="mt-2 leading-[1.7] wrap-anywhere">
          <strong className="font-semibold text-ink">{name}</strong>에서 지원자
          님에게 보낸 시험입니다.
        </p>
        <dl className="mt-4 divide-y divide-line-row border-t border-b border-t-ink border-b-line-row">
          <Fact name="보낸 곳">{name}</Fact>
          <Fact name="문의">{contact}</Fact>
        </dl>
        <p className="text-cell mt-4 leading-[1.7] wrap-anywhere">
          {name}의 구성원이 역량별 점수와 근거가 된 기록을 봅니다.
        </p>
      </div>
    </section>
  );
}

interface FactProps {
  readonly name: string;
  readonly children: ReactNode;
}

function Fact({ name, children }: FactProps) {
  return (
    <div className="grid grid-cols-[72px_minmax(0,1fr)] gap-3 py-2.5">
      <dt className="text-muted">{name}</dt>
      <dd className="font-medium wrap-anywhere text-ink">{children}</dd>
    </div>
  );
}
