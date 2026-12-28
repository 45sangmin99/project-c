import {
  FILE_RETENTION_DAYS,
  SURROUNDINGS_SECONDS,
} from '@project-c/contracts';
import type { ReactNode } from 'react';
import {
  HIDDEN_ON_ALL,
  HIDDEN_ON_DRIVER,
} from '../proctoring/identity/id-card-layout';
import { InviteConsent } from './invite-consent';

const RECORDED = [
  '고객과 나눈 대화',
  'AI 도구에 보낸 지시와 답변, 도구가 실행한 명령',
  '파일을 만들고 고친 내용',
  '제출한 파일과 제출 후 질문에 쓴 답',
];

interface RecordingNoticeProps {
  readonly company: string;
  readonly retentionDays: number;
  readonly isProctored: boolean;
  readonly prepareHref: string;
}

/** 무엇을 누가 얼마나 보는지 알린 다음 동의를 받는다. */
export function RecordingNotice({
  company,
  retentionDays,
  isProctored,
  prepareHref,
}: RecordingNoticeProps) {
  return (
    <section aria-labelledby="recording-title" className="mt-18">
      <h2 id="recording-title" className="title-page">
        응시 기록 안내
      </h2>
      <div className="mt-4 grid grid-cols-2 gap-x-18 border-t border-ink max-lg:grid-cols-1">
        <dl>
          <Term name="기록하는 것">
            <ul className="grid gap-[3px]">
              {RECORDED.map((text) => (
                <li key={text}>{text}</li>
              ))}
              {isProctored && (
                <li>
                  시작하기 전에 웹캠으로 찍은 얼굴 사진과 휴대폰으로 찍은 신분증
                  사진. 휴대폰에서 두 얼굴이 얼마나 비슷한지 자동으로 비교한
                  값을 함께 남기고, 같은 사람인지는 담당자가 판단합니다
                </li>
              )}
              {isProctored && (
                <li>
                  시작하기 전에 휴대폰으로 찍은 책상 사진, 방을 둘러보며 찍은{' '}
                  {SURROUNDINGS_SECONDS}초 영상(소리 없음), 휴대폰을 세운
                  자리에서 찍은 사진, 책상을 치웠다고 확인한 시각. 치울 물건,
                  다른 사람, 추가 화면이 있는지, 모니터와 상반신이 보이는지
                  휴대폰에서 자동으로 찾습니다. 치우지 않고 제출한 것은
                  담당자에게 표시합니다
                </li>
              )}
              {isProctored && (
                <li>
                  시작한 때부터 제출 후 질문이 끝날 때까지 전체 화면, 웹캠,
                  마이크와 휴대폰으로 찍은 옆모습을 녹화한 영상. 휴대폰은 끝난
                  것을 몇 초 늦게 알아 최대 10초 더 녹화할 수 있습니다
                </li>
              )}
              {isProctored && (
                <li>
                  자동으로 확인한 창이나 전체 화면을 벗어난 시각, 모니터가
                  추가된 시각, 웹캠에 나온 얼굴 수, 고개를 옆으로 돌린
                  각도(1초마다), 웹캠의 얼굴이 시작 전 얼굴 사진과 비슷한
                  정도(약 10초마다). 고개를 오래 돌리고 있으면 응시자에게 알리지
                  않고 담당자에게 표시합니다. 표시만 하고 담당자가 판단합니다.
                  응시하는 동안에도 담당자가 이 내용과 영상을 볼 수 있습니다
                </li>
              )}
            </ul>
          </Term>
          {isProctored && (
            <Term name="신분증에서 가리는 것">
              주민등록증과 운전면허증 모두 {HIDDEN_ON_ALL.join(', ')}을 가리고,
              운전면허증은 {HIDDEN_ON_DRIVER.join(', ')}도 가립니다. 휴대폰에서
              검게 칠한 사진을 직접 확인한 다음에 올립니다. 가리기 전의 사진은
              휴대폰에 저장하지 않고, 휴대폰 밖으로 보내지 않습니다.
            </Term>
          )}
          <Term name="하지 않는 것">
            AI 도구의 로그인 정보는 저장하지 않습니다.{' '}
            {isProctored
              ? '휴대폰의 소리는 녹음하지 않습니다. 웹캠의 얼굴은 수를 세고, 고개의 방향을 재고, 시작 전 얼굴 사진과 비교하기만 합니다. 눈동자가 어디를 보는지는 확인하지 않으며, 그 밖에 누구인지 찾지 않습니다. 모두 응시자의 컴퓨터와 휴대폰에서 하고, 비교하려고 만든 얼굴의 특징은 저장하거나 기기 밖으로 보내지 않습니다. 사진과 영상을 외부 AI로 보내지 않습니다. 녹화한 영상, 사진, 자동으로 확인한 내용은 점수에 넣지 않습니다.'
              : '카메라나 화면 녹화로 감독하지 않습니다.'}
          </Term>
          <Term name="확인할 수 없는 것">
            다른 기기에서 AI를 썼는지는 확인할 수 없습니다. 기업이 보는 결과에도
            그렇게 적습니다.
          </Term>
        </dl>
        <dl>
          <Term name="쓰는 곳">
            이 시험의 평가에 씁니다. 결과물과 함께, 고객에게 묻고 AI의 결과를
            확인한 과정도 봅니다.
          </Term>
          <Term name="보는 사람">
            {company}의 구성원이 역량별 점수와 근거가 된 기록을 봅니다. 다른
            지원자와 다른 기업은 볼 수 없습니다.
          </Term>
          <Term name="보관 기간">
            {isProctored ? (
              <ul className="grid gap-[3px]">
                <li>
                  영상과 사진은 시작한 때부터{' '}
                  <Strong>{FILE_RETENTION_DAYS}일</Strong>이 지나거나 그 전에
                  담당자가 검토를 마치면 폐기합니다
                </li>
                <li>
                  자동으로 확인한 내용과 담당자의 판단을 포함한 그 밖의 기록은{' '}
                  <Strong>{retentionDays}일</Strong> 동안 보관한 뒤 삭제합니다.
                  이 기간은 {company}에서 정했습니다
                </li>
              </ul>
            ) : (
              <>
                <Strong>{retentionDays}일</Strong> 동안 보관한 뒤 삭제합니다.
                기간은 {company}에서 정했습니다.
              </>
            )}
          </Term>
        </dl>
      </div>
      <InviteConsent
        isProctored={isProctored}
        retentionDays={retentionDays}
        prepareHref={prepareHref}
      />
    </section>
  );
}

interface TermProps {
  readonly name: string;
  readonly children: ReactNode;
}

function Term({ name, children }: TermProps) {
  return (
    <div className="grid grid-cols-[124px_minmax(0,1fr)] gap-x-4 gap-y-1 border-b border-line-row py-[15px] leading-[1.7] max-md:grid-cols-1">
      <dt className="font-[630] text-ink">{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}

interface StrongProps {
  readonly children: ReactNode;
}

function Strong({ children }: StrongProps) {
  return <strong className="font-[670] text-ink">{children}</strong>;
}
