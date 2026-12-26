import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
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
    /** QR 코드에 넣은 일회용 토큰의 해시. 휴대폰이 연결하면 null로 바꾼다. */
    phonePairingHash: text('phone_pairing_hash').unique(),
    /** 이 시각이 지나면 일회용 토큰을 쓸 수 없다. */
    phonePairingExpiresAt: timestamp('phone_pairing_expires_at', {
      withTimezone: true,
    }),
    startedAt: timestamp('started_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    /** 이 시각이 지나면 영상과 함께 지운다. 시작하기 전에는 짧게 두고, 시작하면 보관 기간만큼 늘린다. */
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
    check(
      'proctoring_sessions_phone_pairing_check',
      sql`(${table.phonePairingHash} is null) = (${table.phonePairingExpiresAt} is null)`,
    ),
    index('proctoring_sessions_invite_token_index').on(table.inviteToken),
    index('proctoring_sessions_expires_at_index').on(table.expiresAt),
  ],
);

/** QR 코드로 연결한 휴대폰. 다시 연결하면 새 행을 만들고 이전 행에는 바꾼 시각을 적는다. */
export const proctoringPhones = pgTable(
  'proctoring_phones',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => proctoringSessions.id, { onDelete: 'cascade' }),
    /** 휴대폰의 쿠키에 있는 토큰의 SHA-256 해시 */
    accessTokenHash: text('access_token_hash').notNull().unique(),
    /** 촬영하거나 영상을 보내고 있다고 마지막으로 알린 시각. 카메라가 꺼져 있으면 null이다. */
    seenAt: timestamp('seen_at', { withTimezone: true }),
    /** 다른 휴대폰으로 바꾼 시각. 그 전에 찍은 영상만 계속 올릴 수 있다. 지금 쓰는 휴대폰이면 null이다. */
    replacedAt: timestamp('replaced_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('proctoring_phones_session_id_index').on(table.sessionId),
    // 감독 하나에 지금 쓰는 휴대폰은 하나뿐이다.
    uniqueIndex('proctoring_phones_current_unique')
      .on(table.sessionId)
      .where(sql`${table.replacedAt} is null`),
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
    /** 웹캠 영상에서 1초마다 센 얼굴 수. 아직 세지 않았으면 null이다. */
    faceCounts: integer('face_counts').array(),
    /** 얼굴을 세다가 실패한 횟수. 계속 실패하는 조각을 끝없이 다시 하지 않는다. */
    analysisFailures: integer('analysis_failures').notNull().default(0),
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
    // 얼굴을 셀 조각을 올라온 순서대로 꺼내는 대기열
    index('proctoring_segments_analysis_queue_index')
      .on(table.uploadedAt)
      .where(
        sql`${table.channel} = 'camera' and ${table.uploadedAt} is not null and ${table.faceCounts} is null`,
      ),
  ],
);

/** 브라우저만 알 수 있는 사건. 기준보다 짧은 것도 모두 저장하고, 의심 장면은 읽을 때 계산한다. */
export const proctoringEvents = pgTable(
  'proctoring_events',
  {
    /** 다시 보내도 한 번만 저장되도록 브라우저가 만든 값을 쓴다. */
    id: uuid().primaryKey(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => proctoringSessions.id, { onDelete: 'cascade' }),
    type: text({ enum: ['window-left', 'monitor-added'] }).notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    /** 아직 이어지고 있으면 null이다. */
    endedAt: timestamp('ended_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'proctoring_events_type_check',
      sql`${table.type} in ('window-left', 'monitor-added')`,
    ),
    index('proctoring_events_session_id_started_at_index').on(
      table.sessionId,
      table.startedAt,
    ),
  ],
);

/** 담당자가 의심 장면마다 고른 판단 */
export const proctoringVerdicts = pgTable(
  'proctoring_verdicts',
  {
    sessionId: uuid('session_id')
      .notNull()
      .references(() => proctoringSessions.id, { onDelete: 'cascade' }),
    /** 의심 장면은 테이블이 없으므로 종류와 판단할 때의 시작, 끝으로 만든 이름으로 가리킨다. */
    flagKey: text('flag_key').notNull(),
    verdict: text({ enum: ['ok', 'suspicious'] }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => sql`now()`),
  },
  (table) => [
    primaryKey({ columns: [table.sessionId, table.flagKey] }),
    check(
      'proctoring_verdicts_verdict_check',
      sql`${table.verdict} in ('ok', 'suspicious')`,
    ),
  ],
);

/** 시작하기 전에 찍은 사진. 파일은 저장소에 있다. */
export const proctoringPhotos = pgTable(
  'proctoring_photos',
  {
    /** 다시 보내도 한 번만 저장되도록 브라우저가 만든 값을 쓴다. */
    id: uuid().primaryKey(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => proctoringSessions.id, { onDelete: 'cascade' }),
    /** id-card는 휴대폰에서 가린 이미지만 받는다. */
    kind: text({ enum: ['face', 'id-card', 'desk', 'placement'] }).notNull(),
    mimeType: text('mime_type').notNull(),
    byteSize: integer('byte_size').notNull(),
    /** 저장소에 파일이 있는 것을 서버가 확인한 시각 */
    uploadedAt: timestamp('uploaded_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'proctoring_photos_kind_check',
      sql`${table.kind} in ('face', 'id-card', 'desk', 'placement')`,
    ),
    index('proctoring_photos_session_id_index').on(table.sessionId),
  ],
);
