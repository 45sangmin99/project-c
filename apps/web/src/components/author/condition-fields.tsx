'use client';

import { MAX_CONDITIONS, PROBLEM_TEXT_LIMITS } from '@project-c/contracts';
import { IconCircleX, IconPlus, IconRefresh, IconX } from '@tabler/icons-react';
import { useState } from 'react';
import { joinClassNames } from '@/lib/class-names';
import { Button, IconButton } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { TextArea, TextInput } from '../ui/fields';
import { Icon } from '../ui/icon';
import { ActionRow } from '../ui/layout';
import type { CheckFailure, ConditionDraft } from './authored-problem';
import { FieldNote } from './field-note';
import { focusField } from './focus-field';
import { FIELD_IDS, getAnswerId, getTopicId } from './missing-fields';
import { getMissingTextId, MissingText } from './missing-text';

const ROW_CLASS =
  'grid grid-cols-[22px_148px_minmax(0,1fr)_36px] gap-2.5 max-md:grid-cols-[16px_minmax(0,1fr)_36px]';

interface ConditionFieldsProps {
  readonly conditions: readonly ConditionDraft[];
  readonly onChange: (conditions: readonly ConditionDraft[]) => void;
  /** 비어 있다고 표시할 입력의 id */
  readonly missingIds?: ReadonlySet<string>;
  /** 관련 주제 입력의 id마다 운영자가 고쳐 달라고 적은 것 */
  readonly asks?: ReadonlyMap<string, string>;
  /** 마지막 확인에서 통과하지 못한 조건 */
  readonly failure?: CheckFailure | null;
  /** 통과하지 못한 뒤에 내용을 고쳤는지 */
  readonly isFailureStale?: boolean;
  readonly onRetry?: () => void;
  readonly isReadOnly?: boolean;
}

export function ConditionFields({
  conditions,
  onChange,
  missingIds = new Set(),
  asks = new Map(),
  failure = null,
  isFailureStale = false,
  onRetry,
  isReadOnly = false,
}: ConditionFieldsProps) {
  /** 지울지 확인하고 있는 조건. 없으면 창을 닫는다. */
  const [target, setTarget] = useState<ConditionDraft | null>(null);

  function addCondition(): void {
    const id = Math.max(0, ...conditions.map((condition) => condition.id)) + 1;
    onChange([...conditions, { id, topic: '', answer: '' }]);
    // 새 줄이 그려진 뒤에 옮긴다.
    requestAnimationFrame(() => focusField(getTopicId(id)));
  }

  function changeCondition(changed: ConditionDraft): void {
    onChange(
      conditions.map((condition) =>
        condition.id === changed.id ? changed : condition,
      ),
    );
  }

  function deleteCondition({ id }: ConditionDraft): void {
    onChange(conditions.filter((condition) => condition.id !== id));
    setTarget(null);
    requestAnimationFrame(() => focusField(FIELD_IDS.addCondition));
  }

  /** 적은 내용이 있으면 지우기 전에 확인한다. */
  function requestDelete(condition: ConditionDraft): void {
    if (condition.topic.trim() || condition.answer.trim()) {
      setTarget(condition);
    } else {
      deleteCondition(condition);
    }
  }

  const targetNumber = target ? conditions.indexOf(target) + 1 : 0;
  return (
    <>
      <h3 className="title-part">숨긴 조건 {conditions.length}개</h3>
      <p className="text-cell mt-[3px] leading-[1.65]">
        응시자가 관련 주제를 물으면 AI 고객이 답해요. 숨긴 조건은 리포트에도
        나와요.
      </p>
      {conditions.length > 0 && (
        <div
          aria-hidden="true"
          className={`label-head mt-3.5 pb-[7px] max-md:hidden ${ROW_CLASS}`}
        >
          <span className="col-start-2">관련 주제</span>
          <span>고객이 알려 줄 내용</span>
        </div>
      )}
      <ol className="max-md:mt-2">
        {conditions.map((condition, index) => (
          <ConditionRow
            key={condition.id}
            condition={condition}
            number={index + 1}
            onChange={changeCondition}
            onDelete={() => requestDelete(condition)}
            missingIds={missingIds}
            ask={asks.get(getTopicId(condition.id))}
            failure={failure?.conditionId === condition.id ? failure : null}
            isFailureStale={isFailureStale}
            onRetry={onRetry}
            isReadOnly={isReadOnly}
          />
        ))}
      </ol>
      {conditions.length === 0 && (
        <div className="text-cell my-4 rounded-control bg-soft p-4">
          <p className="font-semibold text-ink">예시 · 중복 주문 기준</p>
          <p className="mt-1 text-body">
            “주문 번호가 같으면 한 건으로 계산해 주세요.”
          </p>
        </div>
      )}
      {!isReadOnly && (
        <div
          className={
            conditions.length > 0 ? 'border-t border-divider pt-4' : undefined
          }
        >
          <Button
            variant="subtle"
            id={FIELD_IDS.addCondition}
            size="small"
            onClick={addCondition}
            disabled={conditions.length >= MAX_CONDITIONS}
          >
            <Icon icon={IconPlus} size={16} />
            조건 추가
          </Button>
          {missingIds.has(FIELD_IDS.addCondition) && (
            <MissingText fieldId={FIELD_IDS.addCondition}>
              고객에게 물어야 알 수 있는 조건을 하나 이상 적어 주세요.
            </MissingText>
          )}
        </div>
      )}
      <Dialog
        title="조건을 삭제할까요?"
        isOpen={target !== null}
        onClose={() => setTarget(null)}
      >
        <p>
          조건 {targetNumber}. “{target?.answer || target?.topic}”
        </p>
        <p className="mt-2">삭제한 조건은 되돌릴 수 없습니다.</p>
        <ActionRow>
          <Button onClick={() => setTarget(null)}>취소</Button>
          <Button
            variant="danger"
            onClick={() => target && deleteCondition(target)}
          >
            삭제하기
          </Button>
        </ActionRow>
      </Dialog>
    </>
  );
}

interface ConditionRowProps {
  readonly condition: ConditionDraft;
  readonly number: number;
  readonly onChange: (condition: ConditionDraft) => void;
  readonly onDelete: () => void;
  readonly missingIds: ReadonlySet<string>;
  readonly ask: string | undefined;
  readonly failure: CheckFailure | null;
  readonly isFailureStale: boolean;
  readonly onRetry: (() => void) | undefined;
  readonly isReadOnly: boolean;
}

function ConditionRow({
  condition,
  number,
  onChange,
  onDelete,
  missingIds,
  ask,
  failure,
  isFailureStale,
  onRetry,
  isReadOnly,
}: ConditionRowProps) {
  const topicId = getTopicId(condition.id);
  const answerId = getAnswerId(condition.id);
  const failureId = `condition-${condition.id}-failure`;
  const isTopicMissing = missingIds.has(topicId);
  const isAnswerMissing = missingIds.has(answerId);
  const hasFailed = failure !== null && !isFailureStale;
  const topicMissingTextId = isTopicMissing
    ? getMissingTextId(topicId)
    : undefined;
  return (
    <li className="border-t border-divider py-4">
      <div className={`items-start ${ROW_CLASS}`}>
        <strong className="pt-[11px] font-[720] text-ink tabular-nums">
          {number}
        </strong>
        <div>
          <TextInput
            id={topicId}
            aria-label={`조건 ${number}의 관련 주제`}
            aria-invalid={isTopicMissing || hasFailed}
            aria-describedby={failure ? failureId : topicMissingTextId}
            placeholder="관련 주제"
            value={condition.topic}
            onChange={(event) =>
              onChange({ ...condition, topic: event.target.value })
            }
            maxLength={PROBLEM_TEXT_LIMITS.topic}
            readOnly={isReadOnly}
            autoComplete="off"
            className="aria-invalid:border-red! aria-invalid:shadow-[inset_0_0_0_1px_var(--red)]!"
          />
          {isTopicMissing && (
            <MissingText fieldId={topicId}>주제를 적어 주세요.</MissingText>
          )}
        </div>
        <div className="max-md:col-start-2 max-md:row-start-2">
          <TextArea
            id={answerId}
            aria-label={`조건 ${number}에서 고객이 알려 줄 내용`}
            aria-invalid={isAnswerMissing}
            aria-describedby={
              isAnswerMissing ? getMissingTextId(answerId) : undefined
            }
            placeholder="고객이 알려 줄 내용"
            value={condition.answer}
            onChange={(event) =>
              onChange({ ...condition, answer: event.target.value })
            }
            maxLength={PROBLEM_TEXT_LIMITS.answer}
            readOnly={isReadOnly}
            rows={2}
            className="aria-invalid:border-red!"
          />
          {isAnswerMissing && (
            <MissingText fieldId={answerId}>
              고객의 말로 적어 주세요.
            </MissingText>
          )}
        </div>
        {!isReadOnly && (
          <IconButton
            label={`조건 ${number} 삭제`}
            onClick={onDelete}
            className="mt-1"
          >
            <Icon icon={IconX} size={17} />
          </IconButton>
        )}
      </div>
      {ask !== undefined && <FieldNote>{ask}</FieldNote>}
      {failure && (
        <FailureNote
          id={failureId}
          number={number}
          failure={failure}
          isStale={isFailureStale}
          onRetry={onRetry}
        />
      )}
    </li>
  );
}

interface FailureNoteProps {
  readonly id: string;
  readonly number: number;
  readonly failure: CheckFailure;
  readonly isStale: boolean;
  readonly onRetry: (() => void) | undefined;
}

function FailureNote({
  id,
  number,
  failure,
  isStale,
  onRetry,
}: FailureNoteProps) {
  const { title, exchange, advice } = failure;
  return (
    <div
      id={id}
      className={joinClassNames(
        'mt-3.5 mb-1 rounded-panel border bg-surface px-5 pt-[18px] pb-5',
        isStale ? 'border-control-border' : 'border-red',
      )}
    >
      <p className="title-sub flex items-start gap-[9px] text-ink">
        <Icon
          icon={IconCircleX}
          size={19}
          className={isStale ? 'mt-[3px] text-muted' : 'mt-[3px] text-red'}
        />
        {title}
      </p>
      {isStale && (
        <p className="text-cell mt-1">
          고치기 전의 결과입니다. 고친 내용은 아직 확인하지 않았습니다.
        </p>
      )}
      {exchange && (
        <dl className="mt-3">
          <ExchangeRow name="확인 질문" words={exchange.question} />
          <ExchangeRow name="기대한 답" words={exchange.expected} />
          <ExchangeRow name="실제 답" words={exchange.actual} isStrong />
        </dl>
      )}
      <p className="mt-1 border-t border-line-row pt-3 leading-[1.65]">
        {advice}
      </p>
      {onRetry && (
        <Button variant="primary" onClick={onRetry} className="mt-3.5">
          <Icon icon={IconRefresh} size={16} />
          조건 {number} 다시 확인
        </Button>
      )}
    </div>
  );
}

interface ExchangeRowProps {
  readonly name: string;
  readonly words: string;
  readonly isStrong?: boolean;
}

function ExchangeRow({ name, words, isStrong = false }: ExchangeRowProps) {
  return (
    <div className="grid grid-cols-[92px_minmax(0,1fr)] gap-x-3 gap-y-0.5 border-t border-line-row py-[9px] max-md:grid-cols-1">
      <dt className="text-cell">{name}</dt>
      <dd className={joinClassNames('text-ink', isStrong && 'font-semibold')}>
        “{words}”
      </dd>
    </div>
  );
}
