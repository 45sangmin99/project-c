'use client';

import { IconPlus, IconX } from '@tabler/icons-react';
import { useState } from 'react';
import { IconButton, TextButton } from '../ui/button';
import { TextInput } from '../ui/fields';
import { Icon } from '../ui/icon';
import { HelperText } from '../ui/layout';
import styles from './condition-fields.module.css';

export interface ConditionDraft {
  readonly topic: string;
  readonly answer: string;
}

interface ConditionRow extends ConditionDraft {
  readonly key: number;
}

interface ConditionFieldsProps {
  readonly initialConditions: readonly ConditionDraft[];
}

/** 양식 안에 넣어 쓴다. 조건마다 topic과 answer를 같은 순서로 보낸다. */
export function ConditionFields({ initialConditions }: ConditionFieldsProps) {
  const [rows, setRows] = useState<readonly ConditionRow[]>(() =>
    initialConditions.map((condition, key) => ({ ...condition, key })),
  );

  function addRow(): void {
    const key = Math.max(-1, ...rows.map((row) => row.key)) + 1;
    setRows([...rows, { key, topic: '', answer: '' }]);
  }

  return (
    <fieldset>
      <legend className={`label-field ${styles.legend}`}>숨은 조건</legend>
      <HelperText>
        고객이 관련 질문을 받았을 때만 알려 줄 내용을 적습니다.
      </HelperText>
      {rows.map((row, index) => (
        <div key={row.key} className={styles.row}>
          <TextInput
            name="topic"
            aria-label={`조건 ${index + 1}의 관련 주제`}
            placeholder="관련 주제"
            defaultValue={row.topic}
            required
          />
          <TextInput
            name="answer"
            aria-label={`조건 ${index + 1}에서 고객이 알려 줄 내용`}
            placeholder="고객이 알려 줄 내용"
            defaultValue={row.answer}
            required
          />
          <IconButton
            label={`조건 ${index + 1} 삭제`}
            onClick={() => setRows(rows.filter(({ key }) => key !== row.key))}
          >
            <Icon icon={IconX} />
          </IconButton>
        </div>
      ))}
      <TextButton onClick={addRow}>
        <Icon icon={IconPlus} size={16} />
        조건 추가
      </TextButton>
    </fieldset>
  );
}
