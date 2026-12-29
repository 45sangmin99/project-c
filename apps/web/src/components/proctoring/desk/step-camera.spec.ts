import { createElement, createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import type { CameraFacing } from '../media-connection';
import { StepCamera } from './step-camera';

const camera = vi.hoisted((): { facing: CameraFacing } => ({
  facing: 'user',
}));
vi.mock('@/lib/class-names', () => ({
  joinClassNames: (...names: unknown[]) => names.filter(Boolean).join(' '),
}));
vi.mock('../phone/phone-session', () => ({
  usePhone: () => ({ stream: null, facing: camera.facing }),
}));

test.each([
  ['앞면은 거울처럼 뒤집고', 'user', true],
  ['뒷면은 뒤집지 않는다', 'environment', false],
] as const)('%s', (_, facing, isMirrored) => {
  camera.facing = facing;
  const page = renderToStaticMarkup(
    createElement(
      StepCamera,
      { videoRef: createRef<HTMLVideoElement>() },
      createElement('p', null, '9'),
    ),
  );
  expect(page.includes('-scale-x-100')).toBe(isMirrored);
  // 겹쳐 둔 숫자는 뒤집지 않는다.
  expect(page).toContain('<p>9</p>');
});
