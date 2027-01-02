import { PROBLEM_TEXT_LIMITS, PROBLEM_TIME_LIMITS } from '@project-c/contracts';
import { useEffect, useState, type ReactNode } from 'react';
import { DIFFICULTIES } from '../problems/problem';
import { TextArea, TextInput } from '../ui/fields';
import type { ProblemContent } from './authored-problem';
import { ChoiceGroup } from './choice-group';
import { FieldNote } from './field-note';
import { FIELD_IDS } from './missing-fields';
import { getMissingTextId, MissingText } from './missing-text';

const TIME_OPTIONS = PROBLEM_TIME_LIMITS.map((value) => ({
  value,
  label: `${value}분`,
}));

const DIFFICULTY_OPTIONS = DIFFICULTIES.map((value) => ({
  value,
  label: value,
}));

interface ShownFieldsProps {
  readonly content: ProblemContent;
  readonly onChange: (change: Partial<ProblemContent>) => void;
  /** 비어 있다고 표시할 입력의 id */
  readonly missingIds: ReadonlySet<string>;
  /** 입력의 id마다 운영자가 고쳐 달라고 적은 것 */
  readonly asks: ReadonlyMap<string, string>;
  readonly isReadOnly: boolean;
}

/** 문제 화면에 그대로 나오는 내용 */
export function ShownFields({
  content,
  onChange,
  missingIds,
  asks,
  isReadOnly,
}: ShownFieldsProps) {
  const [models, setModels] = useState<string[]>();
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/v1/attempts/coding-models', {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const ids: unknown = await res.json();
        if (Array.isArray(ids) && ids.every((v) => typeof v === 'string'))
          setModels(ids);
      })
      .catch(() => {
        if (!controller.signal.aborted) setModels([]);
      });
    return () => controller.abort();
  }, []);
  const allowed = content.allowedModels;
  function getInputProps(id: string) {
    const isMissing = missingIds.has(id);
    return {
      id,
      readOnly: isReadOnly,
      'aria-invalid': isMissing,
      'aria-describedby': isMissing ? getMissingTextId(id) : undefined,
    };
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <LabeledField
        id={FIELD_IDS.title}
        ask={asks.get(FIELD_IDS.title)}
        label="문제 이름"
        missingText={
          missingIds.has(FIELD_IDS.title) && '문제 이름을 적어 주세요.'
        }
      >
        <TextInput
          {...getInputProps(FIELD_IDS.title)}
          placeholder="예) 중복 주문을 제외한 매출 집계"
          value={content.title}
          onChange={(event) => onChange({ title: event.target.value })}
          maxLength={PROBLEM_TEXT_LIMITS.title}
          autoComplete="off"
          className="text-[1.0625rem]! font-semibold! placeholder:font-normal aria-invalid:border-red!"
        />
      </LabeledField>
      <LabeledField
        id={FIELD_IDS.client}
        ask={asks.get(FIELD_IDS.client)}
        label="고객"
        missingText={
          missingIds.has(FIELD_IDS.client) &&
          '의뢰하는 사람이 누구인지 적어 주세요.'
        }
      >
        <TextInput
          {...getInputProps(FIELD_IDS.client)}
          placeholder="예) 온라인 쇼핑몰 정산 담당자"
          value={content.client}
          onChange={(event) => onChange({ client: event.target.value })}
          maxLength={PROBLEM_TEXT_LIMITS.client}
          autoComplete="off"
          className="aria-invalid:border-red!"
        />
      </LabeledField>
      <LabeledField
        id={FIELD_IDS.scene}
        ask={asks.get(FIELD_IDS.scene)}
        label="상황"
        missingText={
          missingIds.has(FIELD_IDS.scene) &&
          '고객이 지금 어떻게 일하는지 적어 주세요.'
        }
      >
        <TextArea
          {...getInputProps(FIELD_IDS.scene)}
          placeholder="주문 내역에 같은 주문이 여러 번 기록돼 실제보다 매출이 높게 나와요."
          value={content.scene}
          onChange={(event) => onChange({ scene: event.target.value })}
          maxLength={PROBLEM_TEXT_LIMITS.scene}
          rows={3}
          className="aria-invalid:border-red!"
        />
      </LabeledField>
      <LabeledField
        id={FIELD_IDS.request}
        ask={asks.get(FIELD_IDS.request)}
        label="의뢰"
        missingText={
          missingIds.has(FIELD_IDS.request) &&
          '고객이 처음 건네는 말을 적어 주세요.'
        }
      >
        <TextArea
          {...getInputProps(FIELD_IDS.request)}
          placeholder="중복 주문을 제외하고 날짜별 매출을 표로 정리해 주세요."
          value={content.request}
          onChange={(event) => onChange({ request: event.target.value })}
          maxLength={PROBLEM_TEXT_LIMITS.request}
          rows={3}
          className="aria-invalid:border-red!"
        />
        <p className="text-cell mt-2 leading-[1.65] text-muted">
          고객이 처음 요청할 내용만 적어 주세요. 질문해야 알 수 있는 정보는
          ‘숨긴 조건’에 적어 주세요.
        </p>
      </LabeledField>
      <ChoiceGroup
        id={FIELD_IDS.timeLimit}
        ask={asks.get(FIELD_IDS.timeLimit)}
        legend="제한 시간"
        options={TIME_OPTIONS}
        value={content.timeLimitMinutes}
        onChange={(timeLimitMinutes) => onChange({ timeLimitMinutes })}
        missingText={
          missingIds.has(FIELD_IDS.timeLimit) && '제한 시간을 골라 주세요.'
        }
        isReadOnly={isReadOnly}
      />
      <ChoiceGroup
        id={FIELD_IDS.difficulty}
        ask={asks.get(FIELD_IDS.difficulty)}
        legend="난이도"
        options={DIFFICULTY_OPTIONS}
        value={content.difficulty}
        onChange={(difficulty) => onChange({ difficulty })}
        missingText={
          missingIds.has(FIELD_IDS.difficulty) && '난이도를 골라 주세요.'
        }
        isReadOnly={isReadOnly}
      />
      <fieldset
        className="grid gap-2 border-t border-line pt-4"
        disabled={isReadOnly}
      >
        <legend className="label-field">코딩 모델</legend>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={!allowed}
            disabled={!models?.length && !allowed}
            onChange={(e) =>
              onChange({ allowedModels: e.target.checked ? undefined : models })
            }
          />
          제한 없음
        </label>
        {allowed ? (
          <>
            <p className="text-cell text-muted">
              이 문제에서는 선택한 모델만 Pi로 사용할 수 있어요.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {[...new Set([...(models ?? []), ...allowed])].map((id) => (
                <label key={id} className="flex items-center gap-2 text-cell">
                  <input
                    type="checkbox"
                    checked={allowed.includes(id)}
                    disabled={allowed.length === 1 && allowed.includes(id)}
                    onChange={(e) =>
                      onChange({
                        allowedModels: e.target.checked
                          ? [...allowed, id]
                          : allowed.filter((m) => m !== id),
                      })
                    }
                  />
                  {id}
                  {models && !models.includes(id) && ' (연결 안 됨)'}
                </label>
              ))}
            </div>
          </>
        ) : (
          <p className="text-cell text-muted">
            {models?.length === 0
              ? '연결된 모델 목록을 불러오지 못했어요.'
              : '새로 연결되는 모델도 사용할 수 있어요.'}
          </p>
        )}
      </fieldset>
      <div className="border-t border-line pt-[18px]">
        <h3 className="label-field">응시자가 제출할 것</h3>
        <p className="mt-1">소스코드, 실행 가능한 앱, 테스트 코드, 관련 문서</p>
        <p className="text-cell mt-1 leading-[1.65] text-muted">
          개발 문제는 제출물이 모두 같아서 따로 고르지 않습니다.
        </p>
      </div>
    </div>
  );
}

interface LabeledFieldProps {
  readonly id: string;
  readonly label: string;
  readonly missingText: string | false;
  readonly ask: string | undefined;
  readonly children: ReactNode;
}

function LabeledField({
  id,
  label,
  missingText,
  ask,
  children,
}: LabeledFieldProps) {
  return (
    <div>
      <label htmlFor={id} className="label-field mb-[7px] block text-ink">
        {label}
      </label>
      {children}
      {ask !== undefined && <FieldNote>{ask}</FieldNote>}
      {missingText && <MissingText fieldId={id}>{missingText}</MissingText>}
    </div>
  );
}
