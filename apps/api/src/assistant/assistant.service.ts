import {
  BadGatewayException,
  GatewayTimeoutException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import type {
  AssistantReply,
  AssistantRequest,
  Coach,
  GreetingReply,
  GreetingRequest,
  PracticeActivity,
} from '@project-c/contracts';
import { POSTS } from '@project-c/contracts/hiring-posts';
import { hideQueryValues } from '../database/query-error.js';
import type { AssistantData } from './assistant-tools.js';
import { CoachService } from './coach.service.js';
import { chooseGreeting, findSituation } from './greeting.js';
import { PracticeLibrary } from './practice-library.js';
import {
  createToolChooser,
  type ModelConfig,
  readModelConfig,
} from './model-tools.js';
import { runAssistant } from './run-assistant.js';

const TIMEOUT_MS = 45_000;
const WINDOW_MS = 60_000;
const MAX_CALLS_PER_WINDOW = 10;
const MAX_RUNNING = 8;
const koreanDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul',
});

@Injectable()
export class AssistantService {
  private readonly logger = new Logger(AssistantService.name);
  private readonly running = new Set<string>();
  /** 회원마다 최근 1분 동안 요청한 시각. 서버를 여러 대로 늘리면 대수만큼 허용된다. */
  private readonly calls = new Map<string, number[]>();

  constructor(
    private readonly library: PracticeLibrary,
    private readonly coaching: CoachService,
  ) {}

  /** 평가를 보고 정한 이번 목표. 평가받은 제출이 없으면 null이다. */
  async coach(userId: string): Promise<Coach | null> {
    return this.coaching.coach(userId, await this.readData(userId));
  }

  activity(userId: string): Promise<PracticeActivity> {
    return this.library.readActivity(userId);
  }

  /** 묻지 않아도 먼저 건넬 말. 규칙으로 정하고, 새 평가가 있을 때만 코치가 목표를 정한다. */
  async greet(
    userId: string,
    request: GreetingRequest,
  ): Promise<GreetingReply> {
    const data = await this.readData(userId);
    const situation = findSituation(data, request);
    // 내 홈의 연습 코치와 같은 문제를 권한다.
    const coach =
      situation.kind === 'review' && request.excluded.length === 0
        ? await this.coaching.coach(userId, data)
        : null;
    return chooseGreeting(data, situation, coach);
  }

  async answer(
    userId: string,
    request: AssistantRequest,
  ): Promise<AssistantReply> {
    const model = this.readModel();
    if (!model) {
      throw new ServiceUnavailableException('지금은 도우미를 쓸 수 없어요.');
    }
    this.reserve(userId);
    try {
      const data = await this.readData(userId);
      return await this.askModel(model, data, request);
    } finally {
      this.running.delete(userId);
    }
  }

  private readModel(): ModelConfig | null {
    try {
      return readModelConfig();
    } catch {
      // 오류에 키가 섞일 수 있어 내용은 남기지 않는다.
      this.logger.error('ASSISTANT_AI_ 설정이 올바르지 않습니다.');
      return null;
    }
  }

  private async readData(userId: string): Promise<AssistantData> {
    try {
      const [practices, history] = await Promise.all([
        this.library.list(),
        this.library.readHistory(userId),
      ]);
      return {
        ...history,
        practices,
        posts: POSTS,
        today: koreanDate.format(new Date()),
      };
    } catch (error) {
      this.logger.error('문제 목록을 읽지 못했습니다.', hideQueryValues(error));
      throw new ServiceUnavailableException('문제 목록을 읽지 못했어요.');
    }
  }

  private async askModel(
    model: ModelConfig,
    data: AssistantData,
    request: AssistantRequest,
  ): Promise<AssistantReply> {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    try {
      return await runAssistant(
        data,
        request,
        createToolChooser(model, signal),
      );
    } catch (error) {
      // 대화 내용은 기록하지 않는다.
      this.logger.warn(
        `답변 실패: ${error instanceof Error ? error.name : '알 수 없음'}`,
      );
      if (signal.aborted) {
        throw new GatewayTimeoutException('답변이 늦어지고 있어요.');
      }
      throw new BadGatewayException('답변을 만들지 못했어요.');
    }
  }

  private reserve(userId: string): void {
    const since = Date.now() - WINDOW_MS;
    for (const [id, times] of this.calls) {
      const recent = times.filter((time) => time > since);
      if (recent.length > 0) {
        this.calls.set(id, recent);
      } else {
        this.calls.delete(id);
      }
    }
    const recent = this.calls.get(userId) ?? [];
    if (
      this.running.has(userId) ||
      this.running.size >= MAX_RUNNING ||
      recent.length >= MAX_CALLS_PER_WINDOW
    ) {
      throw new HttpException(
        '잠시 후 다시 물어봐 주세요.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    this.calls.set(userId, [...recent, Date.now()]);
    this.running.add(userId);
  }
}
