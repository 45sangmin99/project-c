import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { examInvites } from './exams.js';
import { identityUsers } from './identity.js';

/** 응시 한 번의 감독. 응시 테이블이 생기면 문제와 초대 대신 응시를 가리킨다. */
export const proctoringSessions = pgTable(
  'proctoring_sessions',
  {
    // 운영 DB로 정한 PostgreSQL 17에는 uuidv7()이 없다.
    id: uuid().primaryKey().defaultRandom(),
    mode: text({ enum: ['practice', 'exam'] }).notNull(),
    problemId: text('problem_id').notNull(),
    /** 연습이면 null이다. */
    inviteToken: text('invite_token'),
    /**
     * 응시한 회원. 로그인이 생기기 전에 만든 감독만 null이다.
     * 회원을 지워도 함께 지우지 않는다. 이 행이 먼저 없어지면 저장소의 파일을 찾을 수 없다.
     */
    userId: uuid('user_id').references(() => identityUsers.id),
    /** 응시자의 쿠키에 있는 토큰의 SHA-256 해시 */
    accessTokenHash: text('access_token_hash').notNull(),
    /** QR 코드에 넣은 일회용 토큰의 해시. 휴대폰이 연결하면 null로 바꾼다. */
    phonePairingHash: text('phone_pairing_hash').unique(),
    /** 이 시각이 지나면 일회용 토큰을 쓸 수 없다. */
    phonePairingExpiresAt: timestamp('phone_pairing_expires_at', {
      withTimezone: true,
    }),
    /** 응시자가 책상을 모두 치웠다고 확인한 시각 */
    deskClearedAt: timestamp('desk_cleared_at', { withTimezone: true }),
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
    index('proctoring_sessions_user_id_index').on(table.userId),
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
    /** 응시자의 컴퓨터가 웹캠에서 1초마다 센 얼굴 수. 세지 못한 때는 null이고, 하나도 세지 못했으면 배열 대신 null이다. */
    faceCounts: integer('face_counts').array().$type<(number | null)[]>(),
    /** 웹캠의 얼굴과 시작 전 얼굴 사진의 유사도. 비교하지 못했으면 null이다. 얼굴의 특징은 저장하지 않는다. */
    faceSimilarity: real('face_similarity'),
    /** 얼굴 수와 같은 때에 잰, 고개를 옆으로 돌린 각도. 재지 못한 때는 null이고, 하나도 재지 못했으면 배열 대신 null이다. */
    headYaws: smallint('head_yaws').array().$type<(number | null)[]>(),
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

interface LastFlag {
  readonly type: string;
  readonly startedAt: string;
  readonly endedAt: string;
}

interface UnjudgedScenes {
  readonly type: LastFlag['type'];
  readonly count: number;
  readonly totalMs: number;
  readonly longest: {
    readonly key: string;
    readonly startedAt: string;
    readonly endedAt: string;
  };
}

/**
 * 시작한 응시의 지금 상태와, 저장한 사실로 계산한 의심 장면의 요약. 담당자의 현황판이 모든 기록을 훑지 않게 한다.
 * 다른 테이블의 사실로 다시 만들 수 있다. 몇 초마다 고치므로 감독의 행과 나눈다.
 */
export const proctoringStatuses = pgTable('proctoring_statuses', {
  sessionId: uuid('session_id')
    .primaryKey()
    .references(() => proctoringSessions.id, { onDelete: 'cascade' }),
  /** 응시자의 컴퓨터가 마지막으로 소식을 보낸 시각 */
  computerSeenAt: timestamp('computer_seen_at', { withTimezone: true }),
  /** 화면이나 웹캠의 녹화가 멈춘 시각. 녹화하고 있으면 null이다. */
  recordingStoppedAt: timestamp('recording_stopped_at', {
    withTimezone: true,
  }),
  /** 웹캠에서 얼굴이 사라진 시각. 보이면 null이다. */
  faceAwayAt: timestamp('face_away_at', { withTimezone: true }),
  /** 의심 장면이나 그 판단이 달라질 때마다 1씩 늘린다. */
  factsVersion: integer('facts_version').notNull().default(0),
  /** 아래의 요약을 계산할 때의 factsVersion. 다르면 다시 계산해야 한다. */
  flagsVersion: integer('flags_version').notNull().default(0),
  flagCount: integer('flag_count').notNull().default(0),
  /** 가장 늦게 시작한 의심 장면 */
  lastFlag: jsonb('last_flag').$type<LastFlag>(),
  /** 판단하지 않은 의심 장면을 종류마다 묶은 것. 아직 계산하지 않았으면 null이다. */
  unjudgedScenes: jsonb('unjudged_scenes').$type<UnjudgedScenes[]>(),
});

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

/** 신분증의 얼굴과 facePhotoId의 얼굴을 비교한 결과. 얼굴을 찾지 못했으면 similarity가 null이다. */
interface FaceMatch {
  readonly facePhotoId: string;
  readonly similarity: number | null;
}

/** 시작하기 전에 찍은 사진. 파일은 저장소에 있다. 파일을 폐기해도 확인한 결과를 볼 수 있도록 행은 남긴다. */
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
      enum: ['face', 'id-card', 'desk', 'surroundings', 'placement'],
    }).notNull(),
    mimeType: text('mime_type').notNull(),
    byteSize: integer('byte_size').notNull(),
    /** 저장소에 파일이 있는 것을 서버가 확인한 시각 */
    uploadedAt: timestamp('uploaded_at', { withTimezone: true }),
    /** 휴대폰이 책상, 주변, 배치에서 찾은 것. 확인하지 못했거나 다른 종류면 null이고, 찾은 것이 없으면 빈 배열이다. */
    foundObjects: jsonb('found_objects').$type<readonly FoundObject[]>(),
    /** 휴대폰이 신분증과 얼굴 사진을 비교한 결과. 비교하지 못했거나 다른 종류면 null이다. */
    faceMatch: jsonb('face_match').$type<FaceMatch>(),
    /** 휴대폰이 책상, 주변, 배치의 결과를 보고 넘어간 시각 */
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'proctoring_photos_kind_check',
      sql`${table.kind} in ('face', 'id-card', 'desk', 'surroundings', 'placement')`,
    ),
    index('proctoring_photos_session_id_index').on(table.sessionId),
  ],
);

/**
 * 담당자가 감독 기록을 보거나 바꾼 내역. 영상과 감독을 지운 뒤에도 남긴다.
 * API의 DB 계정은 더하기만 할 수 있고 읽거나 고칠 수 없다.
 */
export const proctoringAccessLogs = pgTable(
  'proctoring_access_logs',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    viewerId: uuid('viewer_id')
      .notNull()
      .references(() => identityUsers.id),
    /** 누구의 기록인지 */
    inviteId: uuid('invite_id')
      .notNull()
      .references(() => examInvites.id),
    action: text({
      enum: [
        'record-viewed',
        'photos-listed',
        'video-played',
        'stills-listed',
        'still-viewed',
        'photo-viewed',
        'status-watched',
        'verdict-set',
        'review-completed',
      ],
    }).notNull(),
    /** 본 감독. 감독이 먼저 지워지므로 외래 키를 걸지 않는다. 초대로 찾아본 것이면 null이다. */
    sessionId: uuid('session_id'),
    /** 재생하거나 정지 화면으로 본 영상 조각, 또는 사진. video-played인데 null이면 응시 중에 실시간으로 본 것이다. */
    fileId: uuid('file_id'),
    /** 접속한 곳. 알 수 없으면 null이다. */
    ipAddress: text('ip_address'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'proctoring_access_logs_action_check',
      sql`${table.action} in ('record-viewed', 'photos-listed', 'video-played', 'stills-listed', 'still-viewed', 'photo-viewed', 'status-watched', 'verdict-set', 'review-completed')`,
    ),
    index('proctoring_access_logs_invite_id_index').on(table.inviteId),
  ],
);
