import type { AssistantRequest } from '@project-c/contracts';
import type { AssistantData } from './assistant-tools.js';

const AMONG_SHOWN =
  /(?:그|이)\s?중|(?:그|위|방금|아까)[^.?!]{0,8}(?:문제|과제|거|것)들?\s?(?:중|가운데)|그\s?(?:문제|과제|것|거)들/;
const EXCEPT_SHOWN = /다른|말고|나머지|더\s?(?:있|없|추천|보여|찾)|또\s/;
const REFERS_BACK =
  /그거|그걸|그것|그\s?문제|그\s?과제|이거|이걸|이\s?문제|이\s?과제|저거|아까|방금|앞에서|위에|번째|하나\s?더/;
const COMPLETE_REQUEST =
  /(?:문제|과제|공고).*(?:찾|추천|골라|시작|풀|있|없|보여|알려)/;

/** "그중에"처럼 방금 보여 준 문제 안에서 고르라는 말인지 */
export function choosesAmongShown(text: string): boolean {
  return AMONG_SHOWN.test(text);
}

/**
 * 앞에서 보여 준 문제를 가리키는 말의 범위를 정한다.
 * 모델에 맡기면 앞에서 찾던 조건이 새 부탁에 섞이고 "그중에"와 "다른 거"를 지키지 않았다.
 */
export function scopeConversation(
  data: AssistantData,
  request: AssistantRequest,
): { readonly data: AssistantData; readonly request: AssistantRequest } {
  const { messages } = request;
  const text = messages.at(-1)?.text ?? '';
  const shown = messages
    .flatMap((message) =>
      message.role === 'assistant' && message.problemIds?.length
        ? [message.problemIds]
        : [],
    )
    .at(-1);
  if (shown && choosesAmongShown(text)) {
    return {
      data: {
        ...data,
        practices: data.practices.filter(({ id }) => shown.includes(id)),
      },
      request,
    };
  }
  if (shown && EXCEPT_SHOWN.test(text)) {
    return {
      data: {
        ...data,
        practices: data.practices.filter(({ id }) => !shown.includes(id)),
      },
      request,
    };
  }
  return {
    data,
    request:
      COMPLETE_REQUEST.test(text) && !REFERS_BACK.test(text)
        ? { ...request, messages: messages.slice(-1) }
        : request,
  };
}
