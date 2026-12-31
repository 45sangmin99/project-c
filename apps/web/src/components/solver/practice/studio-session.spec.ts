import { expect, test } from 'vitest';
import {
  activeProvider,
  defaultWidths,
  resizePanel,
  loginUrl,
  studioChoices,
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

test('실행기에서 확인한 선택지만 표시하며 기존 이미지는 원래 두 도구를 쓴다', () => {
  expect(studioChoices().map((item) => item.provider)).toEqual([
    'raon',
    'antigravity',
  ]);
  expect(
    studioChoices(['raon', 'codex', 'claude']).map((item) => item.name),
  ).toEqual(['RAON', 'Codex', 'Claude Code']);
  expect(
    studioAssistant(activeProvider({}, { provider: 'codex' }))?.label,
  ).toBe('Codex CLI');
  expect(
    studioAssistant(activeProvider({ provider: 'claude' }, { provider: null }))
      ?.label,
  ).toBe('Claude Code CLI');
});

test('로그인 전용 터미널에서는 선택한 공급사의 HTTPS 링크만 연다', () => {
  const official = 'https://auth.openai.com/codex/device';
  expect(loginUrl('codex', official)).toBe(official);
  expect(loginUrl('claude', 'https://claude.ai/oauth/authorize')).toBeTruthy();
  expect(loginUrl('antigravity', 'https://accounts.google.com/')).toBeTruthy();
  expect(loginUrl('claude', official)).toBeNull();
  for (const bad of [
    'http://auth.openai.com/',
    'https://auth.openai.com.evil.net',
    'https://bad@auth.openai.com',
    'https://auth.openai.com:3000',
    'file:///home',
    'javascript:void(0)',
  ])
    expect(loginUrl('codex', bad)).toBeNull();
});
