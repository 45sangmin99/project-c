import { useEffect, useState } from 'react';

function messageTime() {
  return new Date().toLocaleTimeString('ko-KR', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function useSlackArrival(reduced: boolean) {
  const [receivedAt, setReceivedAt] = useState('');
  const [opened, setOpened] = useState(false);

  useEffect(() => {
    if (receivedAt) return;
    const timer = window.setTimeout(
      () => setReceivedAt(messageTime()),
      reduced ? 350 : 1210,
    );
    return () => window.clearTimeout(timer);
  }, [receivedAt, reduced]);

  function openSlack() {
    if (!receivedAt) setReceivedAt(messageTime());
    setOpened(true);
  }

  return {
    scene: opened ? 'live' : receivedAt ? 'notify' : 'arrive',
    receivedAt,
    openSlack,
  };
}
