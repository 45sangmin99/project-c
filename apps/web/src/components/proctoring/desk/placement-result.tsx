import {
  type PhotoCheck,
  type PlacementPart,
  placementPartSchema,
} from '@project-c/contracts';
import { OBJECT_NAMES } from './desk-labels';
import { PhotoWithBoxes } from './photo-with-boxes';
import { listMissingParts, pickPlacementParts } from './preparation-progress';

interface PlacementResultProps {
  readonly photoUrl: string;
  readonly check: PhotoCheck;
}

/** 휴대폰과 컴퓨터가 같은 결과를 보여 준다. 찾지 못했어도 응시자가 보고 넘어갈 수 있다. */
export function PlacementResult({ photoUrl, check }: PlacementResultProps) {
  return (
    <>
      <PlacementPhoto photoUrl={photoUrl} check={check} />
      <PlacementSummary check={check} />
    </>
  );
}

/** 배치 사진과 자동으로 찾은 자리 */
export function PlacementPhoto({ photoUrl, check }: PlacementResultProps) {
  return (
    <PhotoWithBoxes
      src={photoUrl}
      label="배치 사진"
      objects={pickPlacementParts(check)}
    />
  );
}

/** 자동으로 찾은 것과 직접 확인할 것 */
export function PlacementSummary({
  check,
}: Pick<PlacementResultProps, 'check'>) {
  const parts = pickPlacementParts(check);
  return (
    <div role="status" className="mt-3">
      {check.status === 'done' ? (
        <>
          <p className="leading-[1.7]">{describeParts(check)}</p>
          <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
            {placementPartSchema.options.map((part) => (
              <li key={part}>
                <span className="font-semibold text-ink">
                  {OBJECT_NAMES[part]}
                </span>{' '}
                <PartStatus
                  part={part}
                  isFound={parts.some(({ name }) => name === part)}
                />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="leading-[1.7]">
          자동으로 확인하지 못했습니다. 모니터, 상반신, 손이 모두 보이는지
          사진을 직접 보고 넘어가 주세요.
        </p>
      )}
    </div>
  );
}

interface PartStatusProps {
  readonly part: PlacementPart;
  readonly isFound: boolean;
}

function PartStatus({ part, isFound }: PartStatusProps) {
  if (part === 'hand') {
    return <span className="text-ink">직접 확인해 주세요</span>;
  }
  return isFound ? (
    <span className="text-pass-ink">찾음</span>
  ) : (
    <span className="text-caution-ink">찾지 못함</span>
  );
}

function describeParts(check: PhotoCheck): string {
  return listMissingParts(check).length === 0
    ? '모니터와 상반신을 찾았습니다. 손은 자동으로 찾지 않으니 사진에 보이는지 직접 확인해 주세요.'
    : '찾지 못한 것이 있습니다. 사진에 보이지 않으면 휴대폰의 자리를 옮겨 다시 찍고, 보이면 그대로 넘어가 주세요. 자동 확인은 틀릴 수 있습니다. 손은 자동으로 찾지 않으니 직접 확인해 주세요.';
}
