import { type PhotoCheck, placementPartSchema } from '@project-c/contracts';
import { OBJECT_NAMES } from './desk-labels';
import { PhotoWithBoxes } from './photo-with-boxes';
import {
  describeChecking,
  isChecking,
  pickPlacementParts,
} from './preparation-progress';

interface PlacementResultProps {
  readonly photoUrl: string;
  readonly check: PhotoCheck;
}

/** 휴대폰과 컴퓨터가 같은 결과를 보여 준다. 찾지 못했어도 응시자가 보고 넘어갈 수 있다. */
export function PlacementResult({ photoUrl, check }: PlacementResultProps) {
  const parts = pickPlacementParts(check);
  return (
    <>
      <PhotoWithBoxes src={photoUrl} label="배치 사진" objects={parts} />
      <div role="status" className="mt-3">
        {isChecking(check) ? (
          <p className="leading-[1.7]">{describeChecking(check)}</p>
        ) : check.status === 'done' ? (
          <>
            <p className="leading-[1.7]">{describeParts(parts)}</p>
            <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
              {placementPartSchema.options.map((part) => {
                const isFound = parts.some(({ name }) => name === part);
                return (
                  <li key={part}>
                    <span className="font-semibold text-ink">
                      {OBJECT_NAMES[part]}
                    </span>{' '}
                    <span
                      className={isFound ? 'text-pass-ink' : 'text-caution-ink'}
                    >
                      {isFound ? '찾음' : '찾지 못함'}
                    </span>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <p className="leading-[1.7]">
            자동으로 확인하지 못했습니다. 모니터, 상반신, 손이 모두 보이는지
            사진을 직접 보고 넘어가 주세요.
          </p>
        )}
      </div>
    </>
  );
}

function describeParts(parts: PhotoCheck['objects']): string {
  return parts.length === placementPartSchema.options.length
    ? '세 가지를 모두 찾았습니다. 사진에서도 한 번 더 확인해 주세요.'
    : '찾지 못한 것이 있습니다. 사진에 보이지 않으면 휴대폰의 자리를 옮겨 다시 찍고, 보이면 그대로 넘어가 주세요. 자동 확인은 틀릴 수 있습니다.';
}
