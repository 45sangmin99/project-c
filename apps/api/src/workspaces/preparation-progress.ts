import { Injectable } from '@nestjs/common';
import type { WorkspacePreparing } from '@project-c/contracts';
import type { Attempt, Task } from './workspace-policy.js';

/**
 * 가상 환경이 어디까지 준비됐는지. 기다리는 화면에만 쓰므로 DB에 적지 않고 이 프로세스의 메모리에 둔다.
 * API를 다시 시작하면 다음 확인 때 채운다.
 */
@Injectable()
export class PreparationProgress {
  private readonly stages = new Map<
    string,
    WorkspacePreparing & { readonly generation: number }
  >();

  set(task: Task, stage: WorkspacePreparing['stage']): void {
    this.stages.set(task.attemptId, {
      generation: task.generation,
      stage,
      since: task.createdAt.toISOString(),
    });
  }
  clear(attemptId: string): void {
    this.stages.delete(attemptId);
  }
  find(a: Pick<Attempt, 'id' | 'generation' | 'state'>) {
    const saved = this.stages.get(a.id);
    return a.state === 'PREPARING' && saved?.generation === a.generation
      ? { stage: saved.stage, since: saved.since }
      : null;
  }
}
