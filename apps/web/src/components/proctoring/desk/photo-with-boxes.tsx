import type { FoundObject } from '@project-c/contracts';
import { joinClassNames } from '@/lib/class-names';
import { OBJECT_NAMES } from './desk-labels';

interface PhotoWithBoxesProps {
  readonly src: string;
  readonly label: string;
  /** 번호는 순서대로 1부터 붙인다. */
  readonly objects: readonly (Pick<FoundObject, 'name' | 'box'> & {
    readonly isDismissed?: boolean;
  })[];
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
        {/* 이름은 사진 아래의 목록에도 있다. */}
        <div aria-hidden="true">
          {objects.map(({ name, box, isDismissed = false }, index) => (
            <span
              // 같은 이름이 여러 개일 수 있고 순서는 바뀌지 않는다.
              key={index}
              className={joinClassNames(
                'absolute rounded-small border-2',
                isDismissed ? 'border-dashed border-on-fill' : 'border-blue',
              )}
              style={{
                left: `${box.x * 100}%`,
                top: `${box.y * 100}%`,
                width: `${box.width * 100}%`,
                height: `${box.height * 100}%`,
              }}
            >
              <span
                className={joinClassNames(
                  'text-micro absolute px-1.5 py-0.5 whitespace-nowrap',
                  // 작은 물건을 가리지 않게 상자 밖에 적고, 사진 밖으로 나가지 않게 한다.
                  box.y < 0.12 ? 'top-0' : 'bottom-full',
                  box.x > 0.6 ? 'right-0' : 'left-0',
                  isDismissed ? 'bg-ink text-on-fill' : 'bg-blue text-on-fill',
                )}
              >
                {index + 1} {OBJECT_NAMES[name]}
              </span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
