import { FILE_RETENTION_DAYS, getRequiredConsents } from '@project-c/contracts';
import type { ReactNode } from 'react';
import { Fold } from '../ui/fold';
import { ConsentDetails, CONSENTS } from './consent-details';

interface RecordingNoticeProps {
  readonly company: string;
  /** 철회와 삭제, 열람을 요청할 채용 담당자의 연락처 */
  readonly contact: string;
  readonly retentionDays: number;
  readonly isProctored: boolean;
  /** 아래에 동의 항목이 있는지. 있으면 자세한 내용을 항목마다 모달로 본다. */
  readonly hasConsentForm: boolean;
  /** 안내 아래에 놓는 로그인이나 동의 */
  readonly children: ReactNode;
}

/** 무엇을 누가 얼마나 보는지 알린다. 문구를 바꾸면 contracts의 CONSENT_NOTICE_VERSION도 바꾼다. */
export function RecordingNotice({
  company,
  contact,
  retentionDays,
  isProctored,
  hasConsentForm,
  children,
}: RecordingNoticeProps) {
  return (
    <section aria-labelledby="recording-title" className="mt-18">
      <h2 id="recording-title" className="title-page">
        응시 기록 안내
      </h2>
      <ul className="mt-4 grid max-w-[720px] list-disc gap-1.5 ps-5 text-reading">
        <li>
          풀이 과정과 AI와 나눈 대화를 기록합니다.
          {isProctored &&
            ' 화면, 웹캠, 휴대폰 카메라를 녹화하고 마이크로 녹음합니다.'}
        </li>
        {isProctored && (
          <li>
            <Strong>주변 소리와 다른 사람의 목소리도 녹음됩니다.</Strong> 혼자
            있는 방에서 응시해 주세요.
          </li>
        )}
        <li>동의한 뒤에도 이 화면에서 언제든 철회하고 지울 수 있습니다.</li>
      </ul>
      <div className="mt-5 border-t border-ink">
        {!hasConsentForm && (
          <Fold title="무엇을 기록하나요">
            <div className="grid gap-4">
              {getRequiredConsents(isProctored).map((kind) => (
                <div key={kind}>
                  <h3 className="mb-1.5">
                    <Strong>{CONSENTS[kind].title}</Strong>
                  </h3>
                  <ConsentDetails kind={kind} isProctored={isProctored} />
                </div>
              ))}
            </div>
          </Fold>
        )}
        <Fold title="누가 보고 얼마나 보관하나요">
          <p>
            {company}의 구성원만 이 시험의 평가에 쓰려고 봅니다.
            {isProctored &&
              ' 영상과 사진, 자동으로 확인한 내용은 부정행위와 본인 확인에만 씁니다.'}{' '}
            기록은 {company}에서 맡긴 Sphinx가 Amazon Web Services의 서울 데이터
            센터에 보관합니다.
          </p>
          <ul className="mt-3 grid list-disc gap-1 ps-5">
            {isProctored && (
              <li>
                영상과 사진, 얼굴을 비교한 결과는 시작한 때부터{' '}
                <Strong>{FILE_RETENTION_DAYS}일</Strong>이 지나거나 그 전에
                담당자가 검토를 마치면 폐기합니다
              </li>
            )}
            <li>
              {isProctored ? '그 밖의 기록은' : '기록은'}{' '}
              <Strong>{retentionDays}일</Strong> 동안 보관한 뒤 삭제합니다. 이
              기간은 {company}에서 정했습니다
            </li>
          </ul>
        </Fold>
        <Fold title="삭제나 열람을 요청하려면">
          <p>
            본인의 기록은 이 화면에서 지울 수 있습니다. 보거나 고치려면 채용
            담당자에게 요청하세요.
            {isProctored &&
              ' 목소리나 모습이 녹화된 다른 사람도 삭제를 요청할 수 있습니다.'}
          </p>
          <p className="mt-3">문의: {contact}</p>
          <p>
            <a
              href="/privacy"
              target="_blank"
              className="text-blue-hover underline"
            >
              개인정보 처리방침 보기
            </a>
          </p>
        </Fold>
      </div>
      {children}
    </section>
  );
}

interface StrongProps {
  readonly children: ReactNode;
}

function Strong({ children }: StrongProps) {
  return <strong className="font-[670] text-ink">{children}</strong>;
}
