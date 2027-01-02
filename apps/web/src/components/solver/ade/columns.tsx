import type { RefObject } from 'react';
import { AdeColumns } from './ade-columns';
import { type Column, useWork } from './ade-context';

import { LeftColumn } from './left-column';
import { RightColumn } from './right-column';
import { Stage } from './stage';

interface ColumnsProps {
  readonly ref: RefObject<HTMLDivElement | null>;
  readonly column: Column;
}

export function Columns({ ref, column }: ColumnsProps) {
  const { folded } = useWork();
  return (
    <AdeColumns
      column={column}
      folded={folded}
      left={<LeftColumn />}
      center={<Stage ref={ref} />}
      right={<RightColumn />}
    />
  );
}
