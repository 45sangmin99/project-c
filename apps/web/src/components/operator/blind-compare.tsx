import { Button } from '../ui/button';
import { Panel } from '../ui/layout';
import styles from './blind-compare.module.css';

export type ComparisonChoice = 'a' | 'b' | 'similar';

interface BlindCompareProps {
  /** 부르는 쪽에서 순서를 섞어 넘긴다. 어느 모델이 만들었는지는 넘기지 않는다. */
  readonly problemA: string;
  readonly problemB: string;
  readonly onChoose: (choice: ComparisonChoice) => void;
}

/** 한쪽으로 끌리지 않도록 버튼의 모양을 모두 같게 둔다. */
export function BlindCompare({
  problemA,
  problemB,
  onChoose,
}: BlindCompareProps) {
  return (
    <>
      <div className={styles.problems}>
        <Panel>
          <h3 className="title-sub">문제 A</h3>
          <p className="text-reading">“{problemA}”</p>
        </Panel>
        <Panel>
          <h3 className="title-sub">문제 B</h3>
          <p className="text-reading">“{problemB}”</p>
        </Panel>
      </div>
      <div className={styles.choices}>
        <Button onClick={() => onChoose('a')}>A가 더 좋아요</Button>
        <Button onClick={() => onChoose('similar')}>비슷해요</Button>
        <Button onClick={() => onChoose('b')}>B가 더 좋아요</Button>
      </div>
    </>
  );
}
