'use client';

import { useEffect, useState, type ReactNode } from 'react';

interface FontBodyProps {
  family: string;
  children: ReactNode;
}

export function FontBody({ family, children }: FontBodyProps) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // document.fonts.ready는 다운로드 실패 후에도 완료되므로 실제 폰트를 확인한다.
    document.fonts
      .load(`450 16px ${family}`, '스핑크스 Sphinx')
      .then((faces) => setReady(faces.some((face) => face.status === 'loaded')))
      .catch(() => setReady(false));
  }, [family]);

  return (
    <body inert={!ready} style={ready ? undefined : { opacity: 0 }}>
      {children}
    </body>
  );
}
