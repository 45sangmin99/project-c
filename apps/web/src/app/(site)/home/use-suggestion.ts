import {
  type PracticeInterest,
  practiceInterestSchema,
  type Suggestion,
} from '@project-c/contracts';
import { useEffect, useState } from 'react';
import { fetchSuggestion } from '@/components/assistant/api';

const interestKey = (owner: string) => `project-c:practice-interest:${owner}`;

function readInterest(owner: string): PracticeInterest | null {
  try {
    return (
      practiceInterestSchema.safeParse(localStorage.getItem(interestKey(owner)))
        .data ?? null
    );
  } catch {
    // 저장소를 막은 브라우저에서는 매번 다시 고른다.
    return null;
  }
}

type State =
  | { readonly status: 'loading' | 'failed' }
  | { readonly status: 'ready'; readonly suggestion: Suggestion | null };

interface SuggestionControls {
  /** 로그인하지 않았으면 null이다. */
  readonly state: State | null;
  readonly interest: PracticeInterest | null;
  readonly chooseInterest: (interest: PracticeInterest | null) => void;
}

/** 풀이 상태나 관심 직무가 바뀔 때마다 지금 할 일을 다시 받는다. 직무는 이 브라우저에만 저장한다. */
export function useSuggestion(
  owner: string | null,
  situation: string | null,
): SuggestionControls {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [interest, setInterest] = useState<PracticeInterest | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!owner || situation === null) {
      return;
    }
    const request = new AbortController();
    const saved = readInterest(owner);
    setInterest(saved);
    fetchSuggestion(saved, request.signal)
      .then((suggestion) => setState({ status: 'ready', suggestion }))
      .catch(() => {
        if (!request.signal.aborted) {
          setState({ status: 'failed' });
        }
      });
    return () => request.abort();
  }, [owner, situation, version]);

  function chooseInterest(next: PracticeInterest | null): void {
    if (!owner) {
      return;
    }
    try {
      if (next) {
        localStorage.setItem(interestKey(owner), next);
      } else {
        localStorage.removeItem(interestKey(owner));
      }
    } catch {
      setState({ status: 'failed' });
      return;
    }
    setState({ status: 'loading' });
    setVersion((current) => current + 1);
  }

  return { state: owner ? state : null, interest, chooseInterest };
}
