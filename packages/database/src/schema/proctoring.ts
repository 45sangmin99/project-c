import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

/** 응시 한 번의 감독. 응시 테이블이 생기면 문제와 초대 대신 응시를 가리킨다. */
export const proctoringSessions = pgTable(
  'proctoring_sessions',
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    mode: text({ enum: ['practice', 'exam'] }).notNull(),
    problemId: text('problem_id').notNull(),
    /** 연습이면 null이다. */
    inviteToken: text('invite_token'),
    /** 응시자의 쿠키에 있는 토큰의 SHA-256 해시 */
    accessTokenHash: text('access_token_hash').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    /** 이 시각이 지나면 영상과 함께 지운다. */
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'proctoring_sessions_mode_check',
      sql`(${table.mode} = 'exam' and ${table.inviteToken} is not null) or (${table.mode} = 'practice' and ${table.inviteToken} is null)`,
    ),
    index('proctoring_sessions_invite_token_index').on(table.inviteToken),
    index('proctoring_sessions_expires_at_index').on(table.expiresAt),
  ],
);

/** 약 10초짜리 영상 조각. 파일은 저장소에 있다. */
export const proctoringSegments = pgTable(
  'proctoring_segments',
  {
    /** 다시 보내도 한 번만 저장되도록 브라우저가 만든 값을 쓴다. */
    id: uuid().primaryKey(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => proctoringSessions.id, { onDelete: 'cascade' }),
    channel: text({ enum: ['camera', 'screen', 'phone'] }).notNull(),
    mimeType: text('mime_type').notNull(),
    byteSize: integer('byte_size').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    durationMs: integer('duration_ms').notNull(),
    /** 저장소에 파일이 있는 것을 서버가 확인한 시각 */
    uploadedAt: timestamp('uploaded_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'proctoring_segments_channel_check',
      sql`${table.channel} in ('camera', 'screen', 'phone')`,
    ),
    index('proctoring_segments_session_id_started_at_index').on(
      table.sessionId,
      table.startedAt,
    ),
  ],
);
