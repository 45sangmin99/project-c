import { createHash } from 'node:crypto';
import { test, expect, vi } from 'vitest';
import { catalog, mean, replayCase, resolveReplay } from './catalog';

const [item] = catalog;
const [step] = item.steps;
test('M12 uses the original scale and keeps every annotated scene', () => {
  expect(mean(item)).toBe(74.67);
  expect(item.grade.maximum).toBe(120);
  expect(item.steps).toHaveLength(16);
});
test('invalid revisions, ambiguous turns and invalid grades are rejected', () => {
  for (const patch of [
    { version: 2 },
    { steps: [step, step] },
    { grade: { ...item.grade, runs: [121] } },
    { source: { ...item.source, path: '../secret' } },
    { steps: [{ ...step, prompt: [3, 1] }] },
    { steps: [{ ...step, promptHighlight: [-1, 1] }] },
    { steps: [{ ...step, promptHighlight: [2, 2] }] },
  ]) {
    expect(replayCase.safeParse({ ...item, ...patch }).success).toBe(false);
  }
});
test('only selected lines reach the player, with a single fetch per digest', async () => {
  const text = 'private\r\nfirst\r\nsecond\r\nthird\r\nprivate';
  const digest = createHash('sha256').update(text).digest('hex');
  const data = replayCase.parse({
    ...item,
    source: { ...item.source, digest },
    steps: [
      {
        ...step,
        prompt: 2,
        review: 'fir 때문에 달라졌어요.',
        highlight: {
          phrase: 'fir',
          effect: 'improved',
          outcome: 'second',
          outcomeTurn: 1,
        },
        replies: [[3, 4]],
      },
    ],
  });
  const loader = vi.fn(async () => text);
  const result = await resolveReplay(data, loader);
  expect(result.steps[0]).toMatchObject({
    prompt: 'first',
    promptHighlight: [0, 3],
    replies: ['second\nthird'],
  });
  expect(JSON.stringify(result)).not.toContain('private');
  await expect(resolveReplay(data, async () => 'different')).rejects.toThrow(
    'Invalid replay source',
  );
  await resolveReplay(item, loader).catch(() => undefined);
  expect(loader.mock.calls.length).toBe(
    2 +
      new Set([item.source.digest, ...item.steps.map((s) => s.evidence.digest)])
        .size,
  );
});
