import { expect, test } from 'vitest';
import {
  activeProvider,
  defaultWidths,
  resizePanel,
  studioAssistant,
} from './studio-session';

test('연결 전에는 도구 이름을 정하지 않고, 선택한 세션과 재접속 상태의 이름·입력 안내가 일치한다', () => {
  expect(
    studioAssistant(activeProvider({ provider: null }, { provider: null })),
  ).toBeNull();
  expect(activeProvider({}, { provider: 'unsupported' })).toBeNull();
  expect(
    studioAssistant(
      activeProvider({ provider: 'antigravity' }, { provider: null }),
    ),
  ).toMatchObject({
    label: 'Antigravity 프롬프트',
    placeholder: 'Antigravity에게 작업을 요청하세요',
    icon: 'antigravity',
  });
  expect(
    studioAssistant(activeProvider({}, { provider: 'raon' })),
  ).toMatchObject({
    label: 'RAON 프롬프트',
    placeholder: 'RAON에게 작업을 요청하세요',
    icon: 'orca',
  });
});
test('양옆의 영역 크기를 조절해도 가운데 작업 영역이 가장 넓다', () => {
  const expanded = resizePanel(
    resizePanel(defaultWidths, 'left', 90),
    'right',
    90,
  );
  const center = 100 - expanded.left - expanded.right;
  expect(center).toBeGreaterThan(Math.max(expanded.left, expanded.right));
  expect(resizePanel(expanded, 'right', -2).right).toBe(21);
});
