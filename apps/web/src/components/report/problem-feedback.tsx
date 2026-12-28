import { IconStar } from '@tabler/icons-react';
import type { FormAction } from '@/lib/form-action';
import { Button } from '../ui/button';
import { TextInput } from '../ui/fields';
import { Icon } from '../ui/icon';
import styles from './problem-feedback.module.css';

const RATINGS = [1, 2, 3, 4, 5];

interface ProblemFeedbackProps {
  /** rating은 1부터 5까지의 별점, comment는 한 줄 의견이다. */
  readonly action: FormAction;
}

/** 별은 문제를 평가할 때만 쓴다. 응시자의 점수를 별로 나타내지 않는다. */
export function ProblemFeedback({ action }: ProblemFeedbackProps) {
  return (
    <form className={styles.bar} action={action}>
      <strong>문제 리뷰</strong>
      <fieldset className={styles.stars}>
        <legend className="visually-hidden">별점</legend>
        {RATINGS.map((rating) => (
          <label key={rating}>
            <input
              type="radio"
              name="rating"
              value={rating}
              aria-label={`${rating}점`}
              required
            />
            <Icon icon={IconStar} size={24} />
          </label>
        ))}
      </fieldset>
      <TextInput
        name="comment"
        className={styles.comment}
        aria-label="문제 리뷰"
        placeholder="문제의 실무 연관성과 채점 기준은 어땠나요?"
        maxLength={500}
      />
      <Button type="submit" variant="primary">
        리뷰 남기기
      </Button>
    </form>
  );
}
