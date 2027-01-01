'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { sendJson } from '@/lib/send-json';
import type { ToastMessage } from '../ui/toast';

interface AdminRequest {
  readonly method: 'POST' | 'PUT' | 'DELETE';
  readonly path: string;
  readonly body?: unknown;
  /** 바꾼 뒤에 알릴 말 */
  readonly doneText: string;
}

interface AdminAction {
  readonly isSending: boolean;
  readonly toast: ToastMessage | null;
  readonly hideToast: () => void;
  /** 바꿨으면 화면을 새로 읽고 응답을 돌려준다. 실패하면 이유를 알리고 null을 돌려준다. */
  readonly send: (request: AdminRequest) => Promise<Response | null>;
}

export function useAdminAction(): AdminAction {
  const router = useRouter();
  const [isSending, setIsSending] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  async function send(request: AdminRequest): Promise<Response | null> {
    const { method, path, body, doneText } = request;
    setIsSending(true);
    const response = await sendJson(method, `/admin${path}`, body);
    setIsSending(false);
    if (response?.ok) {
      setToast({ text: doneText, tone: 'success' });
      router.refresh();
      return response;
    }
    if (response && response.status < 500) {
      // 그사이에 로그인이 풀렸거나, 다른 관리자가 먼저 바꿨다. 바뀐 상태를 다시 보여 준다.
      router.refresh();
    }
    setToast({ text: describeFailure(response), tone: 'info' });
    return null;
  }

  return { isSending, toast, hideToast: () => setToast(null), send };
}

function describeFailure(response: Response | null): string {
  switch (response?.status) {
    case 401:
      return '로그인이 풀렸어요. 다시 로그인해 주세요.';
    case 404:
    case 409:
      return '그사이에 바뀌었어요. 화면을 확인하고 다시 시도해 주세요.';
    default:
      return '저장하지 못했어요. 잠시 뒤에 다시 시도해 주세요.';
  }
}
