'use client';

import {
  createContext,
  useContext,
  useReducer,
  type Dispatch,
  type ReactNode,
} from 'react';
import {
  getCriterionDraft,
  type CriterionDraft,
  type GradingDraft,
  type GradingSubmission,
} from './grading';

export interface GradingState {
  readonly draft: GradingDraft;
  /** 마지막으로 임시 저장한 시각. 예: 14:32 */
  readonly savedAt: string | null;
  readonly hasUnsavedChanges: boolean;
  readonly isSubmitted: boolean;
}

export interface GradingEntry {
  readonly submission: GradingSubmission;
  readonly state: GradingState;
}

type GradingAction = { readonly submissionId: string } & (
  | {
      readonly type: 'change';
      readonly criterionId: string;
      readonly change: Partial<CriterionDraft>;
    }
  | {
      readonly type: 'toggle-record';
      readonly criterionId: string;
      readonly recordId: string;
    }
  | { readonly type: 'save'; readonly savedAt: string }
  | { readonly type: 'submit' }
);

function changeState(state: GradingState, action: GradingAction): GradingState {
  // 제출한 채점은 바꾸지 않는다.
  if (state.isSubmitted) {
    return state;
  }
  switch (action.type) {
    case 'change': {
      const criterion = getCriterionDraft(state.draft, action.criterionId);
      return {
        ...state,
        draft: {
          ...state.draft,
          [action.criterionId]: { ...criterion, ...action.change },
        },
        hasUnsavedChanges: true,
      };
    }
    case 'toggle-record': {
      const criterion = getCriterionDraft(state.draft, action.criterionId);
      const recordIds = criterion.recordIds.includes(action.recordId)
        ? criterion.recordIds.filter((id) => id !== action.recordId)
        : [...criterion.recordIds, action.recordId];
      return {
        ...state,
        draft: {
          ...state.draft,
          [action.criterionId]: { ...criterion, recordIds },
        },
        hasUnsavedChanges: true,
      };
    }
    case 'save':
      return { ...state, savedAt: action.savedAt, hasUnsavedChanges: false };
    case 'submit':
      return { ...state, hasUnsavedChanges: false, isSubmitted: true };
    default:
      throw new Error(`처리하지 않은 동작: ${action satisfies never}`);
  }
}

function reduceEntries(
  entries: readonly GradingEntry[],
  action: GradingAction,
): readonly GradingEntry[] {
  return entries.map((entry) =>
    entry.submission.id === action.submissionId
      ? { ...entry, state: changeState(entry.state, action) }
      : entry,
  );
}

interface GradingStore {
  readonly entries: readonly GradingEntry[];
  readonly dispatch: Dispatch<GradingAction>;
}

const GradingContext = createContext<GradingStore | null>(null);

interface GradingProviderProps {
  readonly initialEntries: readonly GradingEntry[];
  readonly children: ReactNode;
}

/** 목록과 제출물 사이를 오가도 입력한 내용이 남도록 채점 화면 전체를 감싼다. */
export function GradingProvider({
  initialEntries,
  children,
}: GradingProviderProps) {
  const [entries, dispatch] = useReducer(reduceEntries, initialEntries);
  return (
    <GradingContext value={{ entries, dispatch }}>{children}</GradingContext>
  );
}

export function useGradingStore(): GradingStore {
  const store = useContext(GradingContext);
  if (!store) {
    throw new Error('GradingProvider 안에서만 쓸 수 있습니다');
  }
  return store;
}
