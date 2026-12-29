import {
  type ConsentKind,
  FILE_RETENTION_DAYS,
  SURROUNDINGS_SECONDS,
} from '@project-c/contracts';
import type { ReactNode } from 'react';
import {
  HIDDEN_ON_ALL,
  HIDDEN_ON_DRIVER,
} from '../proctoring/identity/id-card-layout';

interface Consent {
  readonly title: string;
  readonly purpose: string;
}

// 문구를 바꾸면 contracts의 CONSENT_NOTICE_VERSION도 바꾼다.
export const CONSENTS: Readonly<Record<ConsentKind, Consent>> = {
  records: { title: '응시 기록 수집', purpose: '역량 평가용' },
  recording: {
    title: '화면, 웹캠, 휴대폰 녹화와 주변 소리 녹음',
    purpose: '부정행위 확인용',
  },
  photos: {
    title: '얼굴 사진과 개인정보를 가린 신분증 사진 수집',
    purpose: '본인 확인용',
  },
  'face-match': {
    title: '민감정보인 얼굴 특징의 자동 비교',
    purpose: '본인 확인용',
  },
  desk: {
    title: '책상과 방의 사진과 영상 수집',
    purpose: '부정행위 확인용',
  },
};

export function describeRetention(
  kind: ConsentKind,
  retentionDays: number,
): string {
  switch (kind) {
    case 'records':
      return `${retentionDays}일 보관`;
    case 'face-match':
      return `얼굴 특징은 저장 안 함, 비교 결과만 최대 ${FILE_RETENTION_DAYS}일 보관`;
    default:
      return `최대 ${FILE_RETENTION_DAYS}일 보관`;
  }
}

interface ConsentDetailsProps {
  readonly kind: ConsentKind;
  readonly isProctored: boolean;
}

/** 항목 하나에서 무엇을 남기고 무엇을 하지 않는지 */
export function ConsentDetails({ kind, isProctored }: ConsentDetailsProps) {
  return (
    <ul className="grid list-disc gap-1.5 ps-5 leading-[1.7]">
      {listDetails(kind, isProctored)}
    </ul>
  );
}

function listDetails(kind: ConsentKind, isProctored: boolean): ReactNode {
  switch (kind) {
    case 'records':
      return (
        <>
          <li>고객이나 AI와 나눈 대화, 실행한 명령</li>
          <li>만들고 고친 파일, 제출한 답</li>
          {isProctored ? (
            <li>
              부정행위 확인용으로 창이나 전체 화면을 벗어난 시각, 모니터를
              추가한 시각, 웹캠에 나온 얼굴 수와 고개의 각도. 고개를 오래 또는
              여러 번 돌리면 응시자에게 알리지 않고 담당자에게 표시합니다.
            </li>
          ) : (
            <li>카메라나 화면 녹화로 감독하지 않습니다.</li>
          )}
          <li>AI 도구의 로그인 정보는 저장하지 않습니다.</li>
          <li>
            다른 기기에서 AI를 썼는지는 확인할 수 없고, 기업에도 그렇게
            알립니다.
          </li>
        </>
      );
    case 'recording':
      return (
        <>
          <li>
            시작한 때부터 제출 후 질문이 끝날 때까지 전체 화면, 웹캠, 휴대폰으로
            찍은 옆모습을 녹화하고 컴퓨터의 마이크로 녹음합니다. 휴대폰은 최대
            10초 더 녹화할 수 있습니다.
          </li>
          <li>응시하는 동안에도 담당자가 볼 수 있습니다.</li>
          <li>휴대폰으로는 소리를 녹음하지 않습니다.</li>
          <li>점수에 넣지 않고, 외부 AI로 보내지 않습니다.</li>
        </>
      );
    case 'photos':
      return (
        <>
          <li>시작하기 전에 찍은 얼굴 사진과 신분증 사진</li>
          <li>
            신분증에서 {HIDDEN_ON_ALL.join(', ')}을 가립니다. 운전면허증은{' '}
            {HIDDEN_ON_DRIVER.join(', ')}도 가립니다.
          </li>
          <li>
            휴대폰에서 가린 사진을 직접 확인한 다음에 올립니다. 가리기 전의
            사진은 저장하거나 휴대폰 밖으로 보내지 않습니다.
          </li>
        </>
      );
    case 'face-match':
      return (
        <>
          <li>
            신분증과 시작 전 얼굴 사진을 비교하고, 시험 중에는 약 10초마다
            웹캠의 얼굴과 비교합니다.
          </li>
          <li>
            응시자의 컴퓨터와 휴대폰에서 비교합니다. 얼굴의 특징은 저장하거나
            기기 밖으로 보내지 않고, 비슷한 정도만 남깁니다.
          </li>
          <li>같은 사람인지는 담당자가 판단합니다.</li>
        </>
      );
    case 'desk':
      return (
        <>
          <li>
            시작하기 전에 찍은 책상 사진, 방을 둘러본 {SURROUNDINGS_SECONDS}초
            영상(소리 없음), 휴대폰을 세운 자리에서 찍은 사진
          </li>
          <li>
            치울 물건, 다른 사람, 추가 화면이 있는지, 모니터와 상반신이 보이는지
            휴대폰에서 자동으로 찾습니다. 찾은 결과와 책상을 치웠다고 확인한
            시각은 응시 기록과 같은 기간 동안 보관합니다.
          </li>
          <li>치우지 않고 제출한 것은 담당자에게 표시합니다.</li>
        </>
      );
    default:
      throw new Error(`처리하지 않은 동의 항목: ${kind satisfies never}`);
  }
}
