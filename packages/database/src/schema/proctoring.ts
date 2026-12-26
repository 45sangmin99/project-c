import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  index,
  integer,
  jsonb,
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
    /** 책상을 정리하며 치웠다고 확인한 물건 */
    clearedItems: text('cleared_items')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** 컴퓨터에서 배치 사진을 찍으라고 마지막으로 누른 요청. 휴대폰이 소식을 보낼 때 알린다. */
    placementShotId: uuid('placement_shot_id'),
    placementShotAt: timestamp('placement_shot_at', { withTimezone: true }),
    startedAt: timestamp('started_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    /** 이 시각이 지나면 남은 파일과 함께 행을 지운다. 시작하기 전에는 짧게 두고, 시작하면 기록의 보관 기간만큼 늘린다. */
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    /** 이 시각이 지나면 영상과 사진만 먼저 폐기한다. 시작하기 전에는 null이고, expiresAt에 모두 지운다. */
    filesExpireAt: timestamp('files_expire_at', { withTimezone: true }),
    /** 폐기하기로 한 이유. 이 값을 적은 때부터 업로드와 재생을 막고, 그다음에 파일을 지운다. */
    filesDiscardReason: text('files_discard_reason', {
      enum: ['expired', 'reviewed'],
    }),
    /** 저장소의 파일을 처음으로 다 지운 시각. 지우는 중이거나 실패했으면 null이다. */
    filesDeletedAt: timestamp('files_deleted_at', { withTimezone: true }),
    /** 폐기하기 전에 준 주소로 늦게 올라온 파일까지 한 번 더 지운 시각 */
    filesSweptAt: timestamp('files_swept_at', { withTimezone: true }),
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
    check(
      'proctoring_sessions_files_expire_at_check',
      sql`${table.startedAt} is null or ${table.filesExpireAt} is not null`,
    ),
    check(
      'proctoring_sessions_files_discard_reason_check',
      sql`${table.filesDiscardReason} in ('expired', 'reviewed')`,
    ),
    check(
      'proctoring_sessions_files_deleted_at_check',
      sql`${table.filesDeletedAt} is null or ${table.filesDiscardReason} is not null`,
    ),
    index('proctoring_sessions_invite_token_index').on(table.inviteToken),
    index('proctoring_sessions_expires_at_index').on(table.expiresAt),
    // 파일을 폐기할 감독과, 지우다 실패했거나 한 번 더 지워야 하는 감독
    index('proctoring_sessions_files_expire_at_index')
      .on(table.filesExpireAt)
      .where(sql`${table.filesSweptAt} is null`),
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

/** 약 10초짜리 영상 조각. 파일은 저장소에 있다. 파일을 폐기해도 의심 장면을 계산할 수 있도록 행은 남긴다. */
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

/** 책상이나 배치 사진에서 찾은 물건. 위치는 사진의 너비와 높이를 1로 본다. */
interface FoundObject {
  readonly name: string;
  readonly score: number;
  readonly box: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
}

/** 시작하기 전에 찍은 사진과 짧은 영상. 파일은 저장소에 있다. 파일을 폐기해도 확인한 결과를 볼 수 있도록 행은 남긴다. */
export const proctoringPhotos = pgTable(
  'proctoring_photos',
  {
    /** 다시 보내도 한 번만 저장되도록 브라우저가 만든 값을 쓴다. */
    id: uuid().primaryKey(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => proctoringSessions.id, { onDelete: 'cascade' }),
    /** id-card는 휴대폰에서 가린 이미지만 받는다. */
    kind: text({
      enum: ['face', 'id-card', 'surroundings', 'desk', 'placement'],
    }).notNull(),
    mimeType: text('mime_type').notNull(),
    byteSize: integer('byte_size').notNull(),
    /** 저장소에 파일이 있는 것을 서버가 확인한 시각 */
    uploadedAt: timestamp('uploaded_at', { withTimezone: true }),
    /** 물건을 찾기 시작한 시각. 차례를 기다리면 null이다. */
    checkStartedAt: timestamp('check_started_at', { withTimezone: true }),
    /** 물건을 찾지 못한 이유. 올린 뒤 오래 지난 것은 적지 않아도 unavailable로 본다. */
    checkFailure: text('check_failure', {
      enum: ['unavailable', 'unreadable'],
    }),
    /** 확인을 마치기 전에는 null이다. 찾은 것이 없으면 빈 배열이다. */
    foundObjects: jsonb('found_objects').$type<readonly FoundObject[]>(),
    /** 응시자가 “없는 물건입니다”를 고른 물건이 foundObjects에서 몇 번째인지 */
    dismissedIndexes: integer('dismissed_indexes')
      .array()
      .notNull()
      .default(sql`'{}'::integer[]`),
    /** 응시자가 책상이나 배치 사진을 확인하고 넘어간 시각 */
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'proctoring_photos_kind_check',
      sql`${table.kind} in ('face', 'id-card', 'surroundings', 'desk', 'placement')`,
    ),
    check(
      'proctoring_photos_check_failure_check',
      sql`${table.checkFailure} in ('unavailable', 'unreadable')`,
    ),
    index('proctoring_photos_session_id_index').on(table.sessionId),
    // 물건을 찾을 사진을 올라온 순서대로 꺼내는 대기열
    index('proctoring_photos_check_queue_index')
      .on(table.uploadedAt)
      .where(
        sql`${table.kind} in ('desk', 'placement') and ${table.foundObjects} is null and ${table.checkFailure} is null`,
      ),
  ],
);
