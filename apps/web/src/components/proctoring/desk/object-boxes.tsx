import type { FoundObject } from '@project-c/contracts';
import { joinClassNames } from '@/lib/class-names';
import { OBJECT_NAMES } from './desk-labels';

interface ObjectBoxesProps {
  /** 번호는 순서대로 1부터 붙인다. */
  readonly objects: readonly Pick<FoundObject, 'name' | 'box'>[];
}

/** 사진이나 영상 위에 찾은 자리와 이름을 겹쳐 그린다. 이름은 바깥의 글에도 있다. */
export function ObjectBoxes({ objects }: ObjectBoxesProps) {
  return (
    <div aria-hidden="true">
      {objects.map(({ name, box }, index) => (
        <span
          // 같은 이름이 여러 개일 수 있고 순서는 바뀌지 않는다.
          key={index}
          className="pointer-events-none absolute rounded-small border-2 border-blue"
          style={{
            left: `${box.x * 100}%`,
            top: `${box.y * 100}%`,
            width: `${box.width * 100}%`,
            height: `${box.height * 100}%`,
          }}
        >
          <span
            className={joinClassNames(
              'text-micro absolute bg-blue px-1.5 py-0.5 whitespace-nowrap text-on-fill',
              // 작은 물건을 가리지 않게 상자 밖에 적고, 사진 밖으로 나가지 않게 한다.
              box.y < 0.12 ? 'top-0' : 'bottom-full',
              box.x > 0.6 ? 'right-0' : 'left-0',
            )}
          >
            {index + 1} {OBJECT_NAMES[name]}
          </span>
        </span>
      ))}
    </div>
  );
}
