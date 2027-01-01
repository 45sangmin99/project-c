import { ConflictException } from '@nestjs/common';
import {
  assessmentSchema,
  hiringReportSchema,
  type HiringAction,
} from '@project-c/contracts';
import {
  applications as people,
  openings as jobs,
  hiringRounds as rounds,
  hiringEntries as entries,
  hiringEvents as events,
  hiringTrials,
} from '@project-c/database';
import { eq, and, inArray, sql, isNull, lte, gt } from 'drizzle-orm';
import type { Tx } from './recruiting-access.js';

export async function readRounds(tx: Tx, org: string) {
  const plans = await tx
    .select({
      id: rounds.id,
      jobId: rounds.jobId,
      title: rounds.title,
      definition: rounds.definition,
    })
    .from(rounds)
    .innerJoin(jobs, eq(jobs.id, rounds.jobId))
    .where(eq(jobs.organizationId, org))
    .orderBy(rounds.createdAt);
  const rows = await tx
    .select({ entry: entries })
    .from(entries)
    .innerJoin(people, eq(people.id, entries.personId))
    .innerJoin(jobs, eq(jobs.id, people.jobId))
    .innerJoin(
      rounds,
      and(eq(entries.roundId, rounds.id), eq(rounds.jobId, jobs.id)),
    )
    .where(eq(jobs.organizationId, org));
  return {
    rounds: plans.map((p) => ({
      ...p,
      definition: assessmentSchema.nullable().parse(p.definition),
    })),
    entries: rows.map(({ entry: e }) => ({
      personId: e.personId,
      roundId: e.roundId,
      start: e.startsAt.toISOString(),
      end: e.endsAt.toISOString(),
      reminded: !!e.remindedAt,
      state: e.state,
      report: hiringReportSchema.nullable().parse(e.report),
    })),
  };
}

// 기업 소속을 확인하고 공고를 잠근 트랜잭션 안에서만 호출한다.
export async function saveRound(
  tx: Tx,
  job: { id: string; stages: string[] },
  authorId: string,
  a: Extract<HiringAction, { type: 'assign' | 'round' | 'batch' }>,
) {
  const conflict = () => {
    throw new ConflictException();
  };
  if (a.type === 'round') {
    if (
      !job.stages.includes('AI 평가') ||
      !a.definition.title.trim() ||
      !a.definition.problems.length
    )
      return conflict();
    const [result] = await tx
      .insert(rounds)
      .values({
        jobId: job.id,
        title: a.definition.title,
        definition: a.definition,
      })
      .returning({ id: rounds.id });
    return result;
  }
  const ids = a.targets.map((p) => p.id);
  const scope = and(eq(people.jobId, job.id), inArray(people.id, ids));
  const rows = await tx
    .select({
      id: people.id,
      stage: people.stage,
      revision: people.revision,
      invite: people.inviteId,
      state: entries.state,
      trial: hiringTrials.personId,
    })
    .from(people)
    .leftJoin(entries, eq(entries.personId, people.id))
    .leftJoin(hiringTrials, eq(hiringTrials.personId, people.id))
    .where(scope)
    .orderBy(people.id)
    .for('update', { of: people });
  const versions = new Map(a.targets.map((p) => [p.id, p.revision]));
  if (
    rows.length !== ids.length ||
    rows.some((p) => p.revision !== versions.get(p.id))
  )
    return conflict();
  let message: string;
  let stage: string | undefined;
  let interviewStage;
  let memo;
  if (a.type === 'assign') {
    const startsAt = new Date(a.start),
      endsAt = new Date(a.end);
    const [round] = await tx
      .select({ title: rounds.title })
      .from(rounds)
      .where(and(eq(rounds.id, a.roundId), eq(rounds.jobId, job.id)));
    if (
      !round ||
      startsAt >= endsAt ||
      endsAt.getTime() <= Date.now() ||
      rows.some((p) => p.stage !== 'AI 평가' || p.invite || p.trial || p.state)
    )
      return conflict();
    await tx.insert(entries).values(
      ids.map((personId) => ({
        personId,
        roundId: a.roundId,
        startsAt,
        endsAt,
      })),
    );
    message = '평가 배정 · ' + round.title;
  } else {
    switch (a.operation) {
      case 'return':
        // 전형만 되돌린다. 기존 배정, 응시 링크와 결과는 그대로 유지한다.
        if (rows.some((p) => p.stage !== 'AI 평가')) return conflict();
        stage = '서류';
        message = '서류로 이동';
        break;
      case 'reject':
        if (rows.some((p) => p.stage === '불합격')) return conflict();
        stage = '불합격';
        message = '불합격 처리';
        break;
      case 'restore':
        if (!a.previous || rows.some((p) => p.stage !== '불합격'))
          return conflict();
        stage = a.previous;
        message = '불합격 취소 · ' + stage;
        break;
      case 'interview':
        // 서류에서 바로 면접으로 선발할 때는 평가 배정이나 결과를 생성하지 않는다.
        if (rows.every((p) => p.stage === '서류')) {
          const direct = new Set(a.interviews ?? ids);
          if (
            !job.stages.includes('서류') ||
            job.stages.indexOf('면접') <= job.stages.indexOf('서류') ||
            rows.some((p) => p.invite || p.trial || p.state) ||
            direct.size !== ids.length ||
            ids.some((id) => !direct.has(id))
          )
            return conflict();
          stage = '면접';
          message = '서류에서 면접으로 이동';
          break;
        }
        if (
          rows.some(
            (p) =>
              p.state !== '채점 완료' || !['면접', 'AI 평가'].includes(p.stage),
          )
        )
          return conflict();
        if (
          !job.stages.includes('면접') ||
          !job.stages.includes('AI 평가') ||
          a.interviews?.some((id) => !versions.has(id))
        )
          return conflict();
        const selected = new Set(a.interviews ?? ids);
        interviewStage = selected.size
          ? sql`case when ${inArray(people.id, [...selected])} then '면접' else 'AI 평가' end`
          : sql`'AI 평가'`;
        message = '면접 대상자 선정';
        await tx.insert(events).values(
          rows.map((p) => ({
            personId: p.id,
            authorId,
            message: selected.has(p.id) ? message : '면접 대상 해제',
          })),
        );
        break;
      case 'remind': {
        if (rows.some((p) => p.stage !== 'AI 평가')) return conflict();
        const now = new Date();
        const result = await tx
          .update(entries)
          .set({ remindedAt: now })
          .where(
            and(
              inArray(entries.personId, ids),
              eq(entries.state, '미응시'),
              isNull(entries.remindedAt),
              lte(entries.startsAt, now),
              gt(entries.endsAt, now),
            ),
          )
          .returning({ id: entries.personId });
        if (result.length !== ids.length) return conflict();
        message = '평가 알림 기록';
        break;
      }
      case 'memo':
        memo = a.note;
        message = '메모 수정';
        break;
      case 'append':
        message = '메모 추가';
        break;
    }
    if (
      a.operation === 'append' ||
      (a.operation === 'reject' &&
        a.note.trim() &&
        a.note.trim() !== '[불합격 사유]')
    )
      memo = sql`concat_ws(chr(10),nullif(${people.memo},''),${a.note}::text)`;
  }
  if (stage && !job.stages.includes(stage)) return conflict();
  await tx
    .update(people)
    .set({
      stage: interviewStage ?? stage,
      memo,
      revision: sql`${people.revision}+1`,
    })
    .where(scope);
  if (!interviewStage)
    await tx
      .insert(events)
      .values(ids.map((personId) => ({ personId, authorId, message })));
  return { id: job.id };
}
