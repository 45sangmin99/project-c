'use client';

import type { PhotoKind, ProctoringPhotos } from '@project-c/contracts';
import { useEffect, useState } from 'react';
import { createPhotoUrl, findPhotosByInvite } from './photo-api';

type ReviewState =
  | { readonly status: 'loading' | 'missing' | 'failed' }
  | { readonly status: 'ready'; readonly found: ProctoringPhotos };

const MESSAGES = {
  loading: '신분증과 얼굴 사진을 불러오고 있습니다.',
  missing: '감독 기록이 없어 신분증과 얼굴 사진도 없습니다.',
  failed:
    '신분증과 얼굴 사진을 불러오지 못했습니다. 잠시 뒤에 새로고침해 주세요.',
} as const;

interface IdentityReviewProps {
  readonly inviteToken: string;
}

/** 담당자가 신분증의 사진과 시작 전 얼굴을 눈으로 비교한다. */
export function IdentityReview({ inviteToken }: IdentityReviewProps) {
  const [state, setState] = useState<ReviewState>({ status: 'loading' });

  useEffect(() => {
    let isCurrent = true;
    findPhotosByInvite(inviteToken)
      .then((found): ReviewState =>
        found ? { status: 'ready', found } : { status: 'missing' },
      )
      .catch((error: unknown): ReviewState => {
        reportError(error);
        return { status: 'failed' };
      })
      .then((nextState) => {
        if (isCurrent) {
          setState(nextState);
        }
      });
    return () => {
      isCurrent = false;
    };
  }, [inviteToken]);

  if (state.status !== 'ready') {
    return (
      <p role="status" className="text-chat mt-2">
        {MESSAGES[state.status]}
      </p>
    );
  }
  return (
    <>
      <p className="text-chat">
        같은 사람인지 눈으로 비교해 주세요. 자동으로 대조하지 않습니다. 신분증의
        검은 부분은 지원자의 휴대폰에서 가린 개인정보입니다.
      </p>
      <div className="mt-4 grid grid-cols-2 items-start gap-6 max-md:grid-cols-1">
        <Photo found={state.found} kind="id-card" name="신분증" />
        <Photo found={state.found} kind="face" name="시작 전 얼굴 사진" />
      </div>
    </>
  );
}

interface PhotoProps {
  readonly found: ProctoringPhotos;
  readonly kind: PhotoKind;
  readonly name: string;
}

function Photo({ found: { sessionId, photos }, kind, name }: PhotoProps) {
  const [hasFailed, setHasFailed] = useState(false);
  const photo = photos.find((candidate) => candidate.kind === kind);
  return (
    <figure className="m-0">
      <figcaption className="label-field mb-2 text-ink">{name}</figcaption>
      {photo && !hasFailed ? (
        <img
          src={createPhotoUrl(sessionId, photo.id)}
          alt={`지원자의 ${name}`}
          className="aspect-[86/54] w-full rounded-control bg-ink object-contain"
          onError={() => setHasFailed(true)}
        />
      ) : (
        <p className="text-chat grid aspect-[86/54] place-items-center rounded-control bg-soft px-4 text-center">
          {photo
            ? '사진을 불러오지 못했습니다. 새로고침해 주세요.'
            : '올린 사진이 없습니다.'}
        </p>
      )}
    </figure>
  );
}
