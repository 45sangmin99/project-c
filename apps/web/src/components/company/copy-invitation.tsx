'use client';

import { useState } from 'react';
import { TextInput } from '../ui/fields';

/** 지원자에게 전달할 응시 주소. 브라우저에서만 부른다. */
export function createInviteUrl(token: string): string {
  return new URL('/invite/' + encodeURIComponent(token), window.location.origin)
    .href;
}

interface CopyInvitationProps {
  readonly token: string;
  readonly name: string;
}

export function CopyInvitation({ token, name }: CopyInvitationProps) {
  const [label, setLabel] = useState('응시 링크 복사');
  async function copy() {
    try {
      await navigator.clipboard.writeText(createInviteUrl(token));
      setLabel('복사 완료');
    } catch {
      setLabel('링크 선택');
    }
  }
  if (label === '링크 선택') {
    return (
      <TextInput
        readOnly
        aria-label={name + ' 응시 주소'}
        value={createInviteUrl(token)}
        onFocus={(event) => event.target.select()}
      />
    );
  }
  return (
    <button
      type="button"
      className="label-button text-blue-hover"
      aria-label={name + ' ' + label}
      onClick={() => void copy()}
    >
      {label}
    </button>
  );
}
