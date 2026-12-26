'use client';

import { useEffect, useRef, useState } from 'react';
import {
  leaveSandbox,
  sandboxOrigin,
  sandboxRequest,
  TICKET,
} from '@/components/solver/sandbox';

export default function OpenWorkspacePage() {
  const [error, setError] = useState('');
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // The tab inherited a copy of sessionStorage. Drop both the opener and that copy.
    window.opener = null;
    const id = new URLSearchParams(window.location.search).get('room') ?? '';
    sandboxRequest('ticket', { id }, TICKET)
      .then(({ ticket }) => {
        leaveSandbox();
        const form = document.createElement('form');
        form.action = sandboxOrigin() + '/open';
        form.method = 'post';
        const input = document.createElement('input');
        input.type = 'hidden';
        input.name = 'ticket';
        input.value = ticket;
        form.append(input);
        document.body.append(form);
        form.submit();
      })
      .catch(() =>
        setError('IDE 연결이 만료됐습니다. 풀이 탭에서 다시 열어 주세요.'),
      );
  }, []);
  return (
    <main className="container p-10" role="status">
      {error || '개인 작업 공간에 연결하고 있습니다…'}
    </main>
  );
}
