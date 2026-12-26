'use client';

import {
  deskItemSchema,
  type PhotoCheck,
  type ProctoringPhoto,
  type ProctoringPhotos,
} from '@project-c/contracts';
import { IconCheck, IconX } from '@tabler/icons-react';
import { useState, type ReactNode } from 'react';
import { Icon } from '../../ui/icon';
import { createPhotoUrl } from '../identity/photo-api';
import { useInvitePhotos } from '../identity/use-invite-photos';
import { describeFiles } from '../retention/retention-text';
import { CHECKLIST_LABELS, listObjectNames, OBJECT_NAMES } from './desk-labels';
import { PhotoWithBoxes } from './photo-with-boxes';
import {
  findPhoto,
  listMissingParts,
  pickPlacementParts,
} from './preparation-progress';

const MESSAGES = {
  loading: '책상과 배치 사진을 불러오고 있습니다.',
  missing: '감독 기록이 없어 책상과 배치 사진도 없습니다.',
  failed:
    '책상과 배치 사진을 불러오지 못했습니다. 잠시 뒤에 새로고침해 주세요.',
} as const;

interface DeskReviewProps {
  readonly inviteToken: string;
}

/** 담당자가 지원자의 체크리스트, 주변 영상, 책상과 배치 사진을 눈으로 확인한다. */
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
  const placement = findPhoto(found, 'placement');
  const hasFiles = found.files.status === 'kept';
  return (
    <>
      <p className="text-chat">
        {hasFiles
          ? '시작하기 전에 지원자의 휴대폰으로 찍었습니다. 자동 확인은 자주 틀립니다. 없는 물건을 찾거나 있는 물건을 놓칠 수 있으니, 영상과 사진을 직접 보고 판단해 주세요.'
          : `${describeFiles(found.files, Date.now())} 확인한 결과만 남아 있습니다. 자동 확인은 자주 틀립니다.`}
      </p>
      <div className="mt-5 grid grid-cols-2 items-start gap-x-6 gap-y-8 max-md:grid-cols-1">
        <Item title="치웠다고 확인한 물건">
          <ul className="divide-y divide-line-row border-y border-line">
            {deskItemSchema.options.map((item) => {
              const isCleared = found.clearedItems.includes(item);
              return (
                <li
                  key={item}
                  className="flex items-center justify-between gap-3 py-2"
                >
                  <span className="text-ink">{CHECKLIST_LABELS[item]}</span>
                  <span
                    className={
                      isCleared
                        ? 'flex items-center gap-1.5 text-pass-ink'
                        : 'flex items-center gap-1.5 text-caution-ink'
                    }
                  >
                    <Icon icon={isCleared ? IconCheck : IconX} size={16} />
                    {isCleared ? '확인함' : '확인하지 않음'}
                  </span>
                </li>
              );
            })}
          </ul>
        </Item>
        <Item title="책상과 주변 영상">
          <SurroundingsVideo
            sessionId={found.sessionId}
            clip={findPhoto(found, 'surroundings')}
            hasFiles={hasFiles}
          />
        </Item>
        <Item title="책상 사진">
          <ReviewPhoto
            sessionId={found.sessionId}
            photo={desk}
            hasFiles={hasFiles}
            objects={desk?.check?.objects ?? []}
            label="지원자의 책상"
          />
          {desk?.check && (
            <DeskFindings check={desk.check} hasFiles={hasFiles} />
          )}
        </Item>
        <Item title="휴대폰 배치 사진">
          <ReviewPhoto
            sessionId={found.sessionId}
            photo={placement}
            hasFiles={hasFiles}
            objects={
              placement?.check ? pickPlacementParts(placement.check) : []
            }
            label="지원자의 휴대폰 배치"
          />
          {placement?.check && (
            <PlacementFindings
              check={placement.check}
              hasFiles={hasFiles}
              isAccepted={placement.acceptedAt !== null}
            />
          )}
        </Item>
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

interface SurroundingsVideoProps {
  readonly sessionId: string;
  readonly clip: ProctoringPhoto | undefined;
  readonly hasFiles: boolean;
}

function SurroundingsVideo({
  sessionId,
  clip,
  hasFiles,
}: SurroundingsVideoProps) {
  const [hasFailed, setHasFailed] = useState(false);
  if (!clip) {
    return <Empty>올린 영상이 없습니다.</Empty>;
  }
  if (!hasFiles) {
    return <p className="text-chat">영상을 폐기했습니다.</p>;
  }
  if (hasFailed) {
    return <Empty>영상을 불러오지 못했습니다. 새로고침해 주세요.</Empty>;
  }
  return (
    <video
      src={createPhotoUrl(sessionId, clip.id)}
      controls
      muted
      playsInline
      preload="metadata"
      aria-label="지원자의 책상과 주변"
      className="aspect-video w-full rounded-control bg-ink object-contain"
      onError={() => setHasFailed(true)}
    />
  );
}

interface ReviewPhotoProps {
  readonly sessionId: string;
  readonly photo: ProctoringPhoto | undefined;
  readonly hasFiles: boolean;
  readonly objects: PhotoCheck['objects'];
  readonly label: string;
}

function ReviewPhoto({
  sessionId,
  photo,
  hasFiles,
  objects,
  label,
}: ReviewPhotoProps) {
  const [hasFailed, setHasFailed] = useState(false);
  if (!photo) {
    return <Empty>올린 사진이 없습니다.</Empty>;
  }
  if (!hasFiles) {
    return <p className="text-chat">사진을 폐기했습니다.</p>;
  }
  if (hasFailed) {
    return <Empty>사진을 불러오지 못했습니다. 새로고침해 주세요.</Empty>;
  }
  return (
    <PhotoWithBoxes
      src={createPhotoUrl(sessionId, photo.id)}
      label={label}
      objects={objects}
      onError={() => setHasFailed(true)}
    />
  );
}

interface FindingsProps {
  readonly check: PhotoCheck;
  readonly hasFiles: boolean;
}

function DeskFindings({ check, hasFiles }: FindingsProps) {
  if (check.status !== 'done') {
    return <Unchecked hasFiles={hasFiles} />;
  }
  if (check.objects.length === 0) {
    return <p className="mt-3">자동 확인에서 찾은 물건이 없습니다.</p>;
  }
  return (
    <ul className="mt-3 divide-y divide-line-row border-y border-line">
      {check.objects.map(({ name, score, isDismissed }, index) => (
        <li
          // 같은 이름이 여러 개일 수 있고 순서는 바뀌지 않는다.
          key={index}
          className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2"
        >
          <span className="text-ink">
            {index + 1} {OBJECT_NAMES[name]}{' '}
            <span className="text-caption text-muted tabular-nums">
              점수 {score.toFixed(2)}
            </span>
          </span>
          <span className="text-caution-ink">
            {isDismissed
              ? '지원자가 ‘없는 물건입니다’를 고름'
              : '지원자가 답하지 않음'}
          </span>
        </li>
      ))}
    </ul>
  );
}

interface PlacementFindingsProps extends FindingsProps {
  /** 지원자가 “모두 보입니다”를 눌렀는지 */
  readonly isAccepted: boolean;
}

/** 자동으로 찾은 것과 지원자의 답을 나눠 적는다. */
function PlacementFindings({
  check,
  hasFiles,
  isAccepted,
}: PlacementFindingsProps) {
  if (check.status !== 'done') {
    return <Unchecked hasFiles={hasFiles} />;
  }
  return (
    <p className="mt-3 leading-[1.7]">
      {describePlacement(check)}{' '}
      {isAccepted
        ? describePlacementAnswer(check)
        : '지원자는 아직 확인하지 않았습니다.'}
    </p>
  );
}

function describePlacement(check: PhotoCheck): string {
  const missing = listMissingParts(check);
  if (missing.length > 0) {
    return `자동 확인에서 찾지 못한 것: ${listObjectNames(missing.map((name) => ({ name })))}.`;
  }
  return hasFoundHand(check)
    ? '자동 확인에서 모니터, 상반신, 손을 찾았습니다.'
    : '자동 확인에서 모니터와 상반신을 찾았습니다.';
}

function describePlacementAnswer(check: PhotoCheck): string {
  if (hasFoundHand(check)) {
    return '지원자는 모두 보인다고 확인했습니다.';
  }
  return listMissingParts(check).length > 0
    ? '손은 자동으로 찾지 않습니다. 지원자는 모두 보인다고 확인했습니다.'
    : '손은 지원자가 보인다고 확인했습니다.';
}

/** 예전에는 손도 자동으로 찾았다. 그때 확인한 사진의 기록에만 있다. */
function hasFoundHand({ objects }: PhotoCheck): boolean {
  return objects.some(({ name }) => name === 'hand');
}

function Unchecked({ hasFiles }: Pick<FindingsProps, 'hasFiles'>) {
  return (
    <p className="mt-3 leading-[1.7] text-caution-ink">
      자동으로 확인하지 못했습니다.{hasFiles && ' 사진을 직접 봐 주세요.'}
    </p>
  );
}
