'use client';

import type {
  PhotoCheck,
  ProctoringPhoto,
  ProctoringPhotos,
} from '@project-c/contracts';
import { useState, type ReactNode } from 'react';
import { createPhotoUrl } from '../identity/photo-api';
import { MoreDetails } from '../../ui/more-details';
import { useInvitePhotos } from '../identity/use-invite-photos';
import { describeFiles } from '../retention/retention-text';
import { listObjectNames } from './desk-labels';
import { PhotoWithBoxes } from './photo-with-boxes';
import {
  findPhoto,
  listClutter,
  listMissingParts,
} from './preparation-progress';
import { SurroundingsVideo } from './surroundings-video';

const MESSAGES = {
  loading: '책상, 주변, 배치 기록을 불러오고 있습니다.',
  missing: '감독 기록이 없어 책상, 주변, 배치 기록도 없습니다.',
  failed:
    '책상, 주변, 배치 기록을 불러오지 못했습니다. 잠시 뒤에 새로고침해 주세요.',
} as const;

interface DeskReviewProps {
  readonly inviteToken: string;
}

/** 담당자가 지원자의 책상, 주변, 배치를 눈으로 확인한다. */
export function DeskReview({ inviteToken }: DeskReviewProps) {
  const state = useInvitePhotos(inviteToken);
  if (state.status !== 'ready') {
    return (
      <p role="status" className="text-chat mt-2">
        {MESSAGES[state.status]}
      </p>
    );
  }
  return <DeskReviewContent found={state.found} />;
}

interface DeskReviewContentProps {
  readonly found: ProctoringPhotos;
}

export function DeskReviewContent({ found }: DeskReviewContentProps) {
  const desk = findPhoto(found, 'desk');
  const surroundings = findPhoto(found, 'surroundings');
  const placement = findPhoto(found, 'placement');
  const hasFiles = found.files.status === 'kept';
  return (
    <>
      <p className="text-chat">
        {hasFiles
          ? '시작하기 전에 지원자의 휴대폰으로 찍었습니다.'
          : `${describeFiles(found.files, Date.now())} 확인한 결과만 남아 있습니다.`}
      </p>
      <MoreDetails summary="자동 확인을 읽는 법" className="mt-1">
        치울 필요가 없는 것을 찾거나 있는 물건을 놓칠 수 있습니다. 표시한 물건은
        다시 찍으라고 안내한 뒤에도 남아 있던 것입니다.
      </MoreDetails>
      <p className="mt-3 text-ink">
        {found.deskClearedAt === null
          ? '지원자가 책상을 치웠다고 확인하지 않았습니다.'
          : '지원자는 사진을 찍기 전에 책상을 모두 치웠다고 확인했습니다.'}
      </p>
      <div className="mt-5 grid grid-cols-2 items-start gap-x-6 gap-y-8 max-md:grid-cols-1">
        <Item title="책상 사진">
          <ReviewPhoto
            sessionId={found.sessionId}
            photo={desk}
            hasFiles={hasFiles}
            label="지원자의 책상"
          />
          {desk?.check && <Findings check={desk.check} hasFiles={hasFiles} />}
        </Item>
        <Item title="휴대폰 배치 사진">
          <ReviewPhoto
            sessionId={found.sessionId}
            photo={placement}
            hasFiles={hasFiles}
            label="지원자의 휴대폰 배치"
          />
          {placement?.check && (
            <>
              <Findings check={placement.check} hasFiles={hasFiles} />
              {placement.check.status === 'done' && (
                <p className="mt-2 leading-[1.7]">
                  {describePlacement(placement.check)}
                </p>
              )}
            </>
          )}
        </Item>
        {surroundings && (
          <Item title="주변 영상">
            <ReviewPhoto
              sessionId={found.sessionId}
              photo={surroundings}
              hasFiles={hasFiles}
              label="지원자의 주변"
            />
            {surroundings.check && (
              <Findings check={surroundings.check} hasFiles={hasFiles} />
            )}
          </Item>
        )}
      </div>
    </>
  );
}

interface ItemProps {
  readonly title: string;
  readonly children: ReactNode;
}

function Item({ title, children }: ItemProps) {
  return (
    <section>
      <h3 className="label-field mb-2 text-ink">{title}</h3>
      {children}
    </section>
  );
}

interface EmptyProps {
  readonly children: string;
}

function Empty({ children }: EmptyProps) {
  return (
    <p className="text-chat grid aspect-video place-items-center rounded-control bg-soft px-4 text-center">
      {children}
    </p>
  );
}

interface ReviewPhotoProps {
  readonly sessionId: string;
  readonly photo: ProctoringPhoto | undefined;
  readonly hasFiles: boolean;
  readonly label: string;
}

function ReviewPhoto({ sessionId, photo, hasFiles, label }: ReviewPhotoProps) {
  const [hasFailed, setHasFailed] = useState(false);
  if (!photo) {
    return <Empty>올린 사진이 없습니다.</Empty>;
  }
  if (!hasFiles) {
    return <p className="text-chat">파일을 폐기했습니다.</p>;
  }
  if (hasFailed) {
    return <Empty>파일을 불러오지 못했습니다. 새로고침해 주세요.</Empty>;
  }
  const src = createPhotoUrl(sessionId, photo.id);
  const clutter = photo.check ? listClutter(photo.check) : [];
  return photo.kind === 'surroundings' ? (
    <SurroundingsVideo
      src={src}
      objects={clutter}
      onError={() => setHasFailed(true)}
    />
  ) : (
    <PhotoWithBoxes
      src={src}
      label={label}
      objects={clutter}
      onError={() => setHasFailed(true)}
    />
  );
}

interface FindingsProps {
  readonly check: PhotoCheck;
  readonly hasFiles: boolean;
}

/** 다시 찍은 다음에도 남아 있던 것. 넘어갈 때까지 지원자에게 답을 받지 않는다. */
function Findings({ check, hasFiles }: FindingsProps) {
  if (check.status !== 'done') {
    return <Unchecked hasFiles={hasFiles} />;
  }
  const clutter = listClutter(check);
  return clutter.length === 0 ? (
    <p className="mt-3">자동 확인에서 치울 것을 찾지 못했습니다.</p>
  ) : (
    <p className="mt-3 leading-[1.7] text-caution-ink">
      치우지 않은 것으로 보임: {listObjectNames(clutter)} {countFound(clutter)}
    </p>
  );
}

/** 영상에서는 같은 것이 여러 장면에 나오므로 개수가 아니라 장면의 수를 적는다. */
function countFound(clutter: PhotoCheck['objects']): string {
  const times = new Set(clutter.map(({ atMs }) => atMs));
  return times.has(undefined)
    ? `${clutter.length}개`
    : `(장면 ${times.size}개)`;
}

function describePlacement(check: PhotoCheck): string {
  const missing = listMissingParts(check);
  return `${
    missing.length > 0
      ? `자동 확인에서 찾지 못한 것: ${listObjectNames(missing.map((name) => ({ name })))}.`
      : '자동 확인에서 모니터와 상반신을 찾았습니다.'
  } 손은 자동으로 찾지 않으니 보이는지 직접 봐 주세요.`;
}

function Unchecked({ hasFiles }: Pick<FindingsProps, 'hasFiles'>) {
  return (
    <p className="mt-3 leading-[1.7] text-caution-ink">
      자동으로 확인하지 못했습니다.{hasFiles && ' 직접 봐 주세요.'}
    </p>
  );
}
