'use client';

import { useState } from 'react';
import {
  hasFinishedDesk,
  hasFinishedPlacement,
  hasFinishedSurroundings,
} from '../desk/preparation-progress';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import {
  openDesk,
  openIdCard,
  openPlacement,
  openSurroundings,
  usePhone,
} from './phone-session';

/** 시작하기 전에 마친 단계를 골라 다시 찍는다. 연습에서 건너뛴 단계도 여기에서 찍는다. */
export function RetakeMenu() {
  const { idCard, photos } = usePhone();
  const [isOpen, setIsOpen] = useState(false);
  const steps = [
    { name: '신분증', isDone: idCard === 'uploaded', open: openIdCard },
    { name: '책상', isDone: hasFinishedDesk(photos), open: openDesk },
    {
      name: '주변',
      isDone: hasFinishedSurroundings(photos),
      open: openSurroundings,
    },
    {
      name: '옆모습',
      isDone: hasFinishedPlacement(photos),
      open: openPlacement,
    },
  ];
  return (
    <>
      <Button size="large" className="w-full" onClick={() => setIsOpen(true)}>
        다시 찍기
      </Button>
      <Dialog
        title="무엇을 다시 찍을까요?"
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
      >
        <div className="grid gap-2.5">
          {steps.map(({ name, isDone, open }) => (
            <Button key={name} size="large" onClick={open}>
              {name} {isDone ? '다시 찍기' : '찍기'}
            </Button>
          ))}
        </div>
      </Dialog>
    </>
  );
}
