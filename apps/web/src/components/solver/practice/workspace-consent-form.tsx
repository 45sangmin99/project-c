'use client';

import {
  workspaceConsentStatus,
  workspaceConsentVersion,
} from '@project-c/contracts';
import { useState } from 'react';
import { Button, ButtonLink } from '../../ui/button';
import { api, describe } from './api';

interface WorkspaceConsentFormProps {
  readonly submitLabel: string;
  readonly cancelHref: string;
  readonly onAgreed: () => void | Promise<void>;
  readonly browserAssessment?: boolean;
}

/** 가상 환경에서 남기는 기록에 동의를 받는다. 서버가 회원마다 한 번만 받는다. */
export function WorkspaceConsentForm({
  submitLabel,
  cancelHref,
  onAgreed,
  browserAssessment = false,
}: WorkspaceConsentFormProps) {
  const [required, setRequired] = useState(false);
  const [training, setTraining] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  async function agree(): Promise<void> {
    if (!required || busy) return;
    setBusy(true);
    setNotice('');
    try {
      await api('/consent', workspaceConsentStatus, {
        required: true,
        training,
        version: workspaceConsentVersion,
      });
      await onAgreed();
    } catch (error) {
      setNotice(describe(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {browserAssessment ? (
        <p>
          카메라나 가상환경 없이 바로 시험을 시작해요. 답안은 자동 저장되고, AI
          활용·전문평가에서는 제공 자료를 첨부해 RAON에 질문할 수 있어요.
        </p>
      ) : (
        <p>
          연결한 AI가 질문과 작업 파일을 참고해 답변하고 코드를 작성합니다.
          로그인 전용 터미널의 입출력은 수집하지 않습니다.
        </p>
      )}
      <section className="grid gap-3 rounded-panel bg-(--sand) p-5">
        <h2 className="label-head">어떤 기록을 남기나요?</h2>
        {browserAssessment ? (
          <p>
            답안과 AI 질문·응답을 저장합니다. 이 동의는 가상환경 실습에도
            적용돼요. 실습할 때는 도구 활동, 터미널 명령과 결과, 파일 변경,
            담당자 대화, 화면 이탈도 기록하며 로그인 전용 터미널은 제외합니다.
          </p>
        ) : (
          <p>
            풀이 과정 확인을 위해 질문과 AI 답변, 도구 활동, 터미널 명령과 결과,
            파일 변경, 담당자 대화, 화면 이탈 기록을 저장합니다.
          </p>
        )}
        <p>
          포기하거나 장기 장애로 무효가 되면 작업 자료와 기록을 삭제합니다.
          완료한 제출물은 회원 탈퇴 시까지 보관합니다. 행동 기록의 최종 보관
          기간은 검토 중입니다.
        </p>
      </section>
      <label className="flex items-start gap-3">
        <input
          className="mt-1 size-4 shrink-0"
          type="checkbox"
          checked={required}
          onChange={(e) => setRequired(e.target.checked)}
        />
        <span>평가에 필요한 기록 수집에 동의합니다. (필수)</span>
      </label>
      <label className="flex items-start gap-3">
        <input
          className="mt-1 size-4 shrink-0"
          type="checkbox"
          checked={training}
          onChange={(e) => setTraining(e.target.checked)}
        />
        <span>
          비식별 처리한 완료 기록을 모델 파인튜닝에 활용하는 데 동의합니다.
          (선택)
        </span>
      </label>
      <p className="text-cell">
        선택 동의 여부는 평가에 영향을 주지 않습니다. 내 활동의 내 정보에서
        철회할 수 있어요. 공급사 이용 조건을 확인하기 전에는 AI 답변과 파생
        자료를 학습에 사용하지 않습니다.
      </p>
      {notice && <p role="alert">{notice}</p>}
      <div className="flex flex-wrap gap-3">
        <Button
          variant="primary"
          disabled={!required || busy}
          onClick={() => void agree()}
        >
          {submitLabel}
        </Button>
        <ButtonLink href={cancelHref}>돌아가기</ButtonLink>
      </div>
    </>
  );
}
