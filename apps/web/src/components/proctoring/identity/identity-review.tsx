'use client';

import type { PhotoKind, ProctoringPhotos } from '@project-c/contracts';
import { useState } from 'react';
import { describeFiles } from '../retention/retention-text';
import { describeMatchToReviewer } from './face-match-text';
import { createPhotoUrl } from './photo-api';
import { useInvitePhotos } from './use-invite-photos';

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
  const state = useInvitePhotos(inviteToken);
  if (state.status !== 'ready') {
    return (
      <p role="status" className="text-chat mt-2">
        {MESSAGES[state.status]}
      </p>
    );
  }
  const { files } = state.found;
  const match = (
    <p className="mt-3 text-ink">{describeMatchToReviewer(state.found)}</p>
  );
  if (files.status !== 'kept') {
    return (
      <>
        <p className="text-chat">{describeFiles(files, Date.now())}</p>
        {match}
      </>
    );
  }
  return (
    <>
      <p className="text-chat">
        같은 사람인지 눈으로 비교해 주세요. 자동 비교는 지원자의 휴대폰에서 한
        것이고, 기준도 한국 신분증으로 정한 값이 아니므로 참고만 해 주세요.
        신분증의 검은 부분은 지원자의 휴대폰에서 가린 개인정보입니다.
      </p>
      {match}
      <div className="mt-4 grid grid-cols-2 items-start gap-6 max-md:grid-cols-1">
        <Photo found={state.found} kind="id-card" name="신분증" />
        <Photo found={state.found} kind="face" name="시작 전 얼굴 사진" />
        {state.found.photos.some(({ kind }) => kind === 'face-turned') && (
          <Photo
            found={state.found}
            kind="face-turned"
            name="고개를 돌린 얼굴 사진"
          />
        )}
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
