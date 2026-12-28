'use client';

import { type AdminMember, adminMembersSchema } from '@project-c/contracts';
import { IconPlus } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { formatKoreanTime } from '@/lib/korean-time';
import { Button } from '../ui/button';
import { TextInput } from '../ui/fields';
import { Icon } from '../ui/icon';
import { PROVIDER_NAMES } from './provider-names';

const SEARCH_ID = 'reviewer-search';
const SEARCH_DELAY_MS = 250;
const MAX_RESULTS = 5;

interface ReviewerPickerProps {
  /** 이미 고른 회원. 결과에서 뺀다. */
  readonly pickedIds: readonly string[];
  readonly isDisabled: boolean;
  readonly onPick: (member: AdminMember) => void;
}

/** 이름을 적지 않으면 방금 가입한 사람부터 보여 준다. */
export function ReviewerPicker({
  pickedIds,
  isDisabled,
  onPick,
}: ReviewerPickerProps) {
  const [name, setName] = useState('');
  /** 아직 받지 못했으면 null이다. */
  const [found, setFound] = useState<readonly AdminMember[] | null>(null);
  const [hasFailed, setHasFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function search(): Promise<void> {
      try {
        const query = new URLSearchParams({ q: name });
        const response = await fetch(`/api/admin/members?${query}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`회원을 찾지 못했습니다: ${response.status}`);
        }
        setFound(adminMembersSchema.parse(await response.json()).members);
        setHasFailed(false);
      } catch (error) {
        if (!controller.signal.aborted) {
          reportError(error);
          setHasFailed(true);
        }
      }
    }
    const timer = setTimeout(
      () => void search(),
      name === '' ? 0 : SEARCH_DELAY_MS,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [name]);

  const candidates = (found ?? []).filter(({ id }) => !pickedIds.includes(id));
  return (
    <div>
      <label
        htmlFor={SEARCH_ID}
        className="label-field mb-[7px] block text-ink"
      >
        회원 찾기
      </label>
      <TextInput
        id={SEARCH_ID}
        type="search"
        value={name}
        maxLength={100}
        autoComplete="off"
        placeholder="이름"
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          // 양식 안에서 Enter를 눌러도 기업이 등록되지 않게 한다.
          if (event.key === 'Enter') {
            event.preventDefault();
          }
        }}
      />
      <p role="status" className="text-cell mt-3">
        {describeResult({ name, found, candidates, hasFailed })}
      </p>
      {!hasFailed && candidates.length > 0 && (
        <ul className="mt-1.5 divide-y divide-line-row border-y border-line-row">
          {candidates.slice(0, MAX_RESULTS).map((member) => (
            <li
              key={member.id}
              className="flex items-center justify-between gap-4 py-2.5"
            >
              <MemberIdentity member={member} />
              <Button
                size="small"
                disabled={isDisabled}
                onClick={() => onPick(member)}
                aria-label={`${member.name}, ${PROVIDER_NAMES[member.provider]} 담당자로 추가`}
              >
                <Icon icon={IconPlus} size={15} />
                추가
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface SearchResult {
  readonly name: string;
  readonly found: readonly AdminMember[] | null;
  readonly candidates: readonly AdminMember[];
  readonly hasFailed: boolean;
}

function describeResult(result: SearchResult): string {
  const { name, found, candidates, hasFailed } = result;
  if (hasFailed) {
    return '회원을 불러오지 못했습니다. 이름을 다시 적어 주세요.';
  }
  if (found === null) {
    return '회원을 불러오고 있습니다.';
  }
  if (candidates.length === 0) {
    return '찾는 회원이 없습니다. 한 번이라도 로그인한 사람만 나옵니다.';
  }
  if (candidates.length > MAX_RESULTS) {
    return name.trim() === ''
      ? '최근에 가입한 회원입니다.'
      : `${MAX_RESULTS}명만 보여 줍니다. 이름을 더 적어 주세요.`;
  }
  return name.trim() === ''
    ? '최근에 가입한 회원입니다.'
    : `${candidates.length}명을 찾았습니다.`;
}

interface MemberIdentityProps {
  readonly member: Pick<AdminMember, 'id' | 'name' | 'provider'> & {
    readonly joinedAt?: string | null;
  };
}

/** 이름이 같은 사람을 구별할 수 있게 로그인 방식과 ID의 앞부분을 함께 보여 준다. */
export function MemberIdentity({
  member: { id, name, provider, joinedAt },
}: MemberIdentityProps) {
  const details = [
    PROVIDER_NAMES[provider],
    ...(joinedAt ? [`${formatKoreanTime(joinedAt)} 가입`] : []),
  ];
  return (
    <span className="min-w-0">
      <strong className="block truncate font-semibold text-ink">{name}</strong>
      <span className="text-caption">
        {details.join(', ')}{' '}
        <span className="font-mono" title={id}>
          {id.slice(0, 8)}
        </span>
      </span>
    </span>
  );
}
