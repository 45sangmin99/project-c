'use client';

import type { ComputerChannel } from '@project-c/contracts';
import { useState } from 'react';
import { Button } from '../ui/button';
import { connectChannel } from './proctoring-session';

interface ConnectButtonProps {
  /** 여러 개면 차례로 연결하고, 하나라도 실패하면 멈춘다. */
  readonly channels: readonly ComputerChannel[];
  readonly children: string;
}

/** 연결하지 못하면 이유와 할 일을 버튼 아래에 적는다. */
export function ConnectButton({ channels, children }: ConnectButtonProps) {
  const [message, setMessage] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);

  async function connect(): Promise<void> {
    setIsConnecting(true);
    setMessage(null);
    let failure: string | null = null;
    for (const channel of channels) {
      failure ??= await connectChannel(channel);
    }
    setMessage(failure);
    setIsConnecting(false);
  }

  return (
    <div>
      <Button
        variant="primary"
        size="large"
        disabled={isConnecting}
        onClick={() => {
          connect().catch(reportError);
        }}
      >
        {children}
      </Button>
      <p role="alert" className="text-chat mt-2.5 text-red empty:hidden">
        {message}
      </p>
    </div>
  );
}
