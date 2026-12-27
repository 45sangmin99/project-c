import type { FoundObject } from '@project-c/contracts';
import { ObjectBoxes } from './object-boxes';

interface PhotoWithBoxesProps {
  readonly src: string;
  readonly label: string;
  /** 번호는 순서대로 1부터 붙인다. */
  readonly objects: readonly Pick<FoundObject, 'name' | 'box'>[];
  readonly onError?: () => void;
}

/** 사진 위에 찾은 물건의 자리와 이름을 그린다. */
export function PhotoWithBoxes({
  src,
  label,
  objects,
  onError,
}: PhotoWithBoxesProps) {
  return (
    <div className="grid place-items-center overflow-hidden rounded-control bg-ink">
      <div className="relative">
        <img
          src={src}
          alt={label}
          className="block max-h-[60dvh] max-w-full landscape-phone:max-h-[calc(100dvh-24px)]"
          onError={onError}
        />
        <ObjectBoxes objects={objects} />
      </div>
    </div>
  );
}
