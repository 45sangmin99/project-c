import { ECSClient } from '@aws-sdk/client-ecs';
import { afterEach, expect, test, vi } from 'vitest';
import { TaskRuntime } from './task-runtime.js';
import type { WorkspaceConfig } from './workspace-config.js';
import type { Task } from './workspace-policy.js';

const task = {
  attemptId: 'a1',
  generation: 1,
  taskId: 'task-1',
  launchId: 'launch-1',
  cluster: 'test',
  createdAt: new Date(),
} as Task;

afterEach(() => {
  vi.restoreAllMocks();
});

async function describe(lastStatus: string | null) {
  vi.spyOn(ECSClient.prototype, 'send').mockResolvedValue({
    tasks: lastStatus
      ? [
          {
            taskArn: 'task-1',
            startedBy: 'launch-1',
            lastStatus,
            attachments: [
              { details: [{ name: 'privateIPv4Address', value: '10.0.0.5' }] },
            ],
          },
        ]
      : [],
  } as never);
  const config = { region: 'ap-northeast-2', enabled: false };
  return new TaskRuntime(config as WorkspaceConfig).describe(task);
}

test.each([
  ['아직 목록에 없으면', null, { state: 'pending', stage: 'placing' }],
  [
    '자리를 찾는 중이면',
    'PROVISIONING',
    { state: 'pending', stage: 'placing' },
  ],
  [
    '이미지를 받는 중이면',
    'PENDING',
    { state: 'pending', stage: 'downloading' },
  ],
  ['켜졌으면', 'RUNNING', { state: 'ready' }],
])('%s 그 단계를 알린다', async (_, lastStatus, expected) => {
  expect(await describe(lastStatus)).toMatchObject(expected);
});
