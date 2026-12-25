import { IconBook, IconFileText } from '@tabler/icons-react';
import { Avatar } from '../ui/avatar';
import { Icon } from '../ui/icon';
import { Deliverables, type Deliverable } from './deliverables';
import styles from './studio.module.css';

interface StudioBriefProps {
  readonly client: string;
  readonly request: string;
  readonly materials: readonly string[];
  readonly deliverables: readonly Deliverable[];
}

/** 기본 문제만 보여 준다. 자세한 조건은 고객에게 물어 알아낸다. */
export function StudioBrief({
  client,
  request,
  materials,
  deliverables,
}: StudioBriefProps) {
  return (
    <section className={styles.brief} aria-label="의뢰">
      <div className={styles.heading}>
        <Icon icon={IconBook} />
        <h2>의뢰</h2>
      </div>
      <div className={styles.briefBody}>
        <p className={styles.person}>
          <Avatar name={client} size={30} />
          {client}
        </p>
        <blockquote>{request}</blockquote>
        <h3>받은 자료</h3>
        <ul className={styles.materials}>
          {materials.map((path) => (
            <li key={path}>
              <Icon icon={IconFileText} size={17} />
              {path}
            </li>
          ))}
        </ul>
        <h3>제출할 것</h3>
        <Deliverables items={deliverables} />
        <h3>더 알고 싶다면</h3>
        <p>
          자세한 조건은 적혀 있지 않습니다. 고객 채팅에서 고객에게 물어보세요.
        </p>
      </div>
    </section>
  );
}
