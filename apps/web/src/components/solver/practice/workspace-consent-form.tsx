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
        <h2 className="label-head">풀이 과정 기록과 이용 안내</h2>
        <p>
          스핑크스는 본인 인증을 마치고 풀이를 시작한 때부터 제출할 때까지
          기록을 수집합니다. 평가와 본인 복기에 사용하며, 필수 수집에 동의하지
          않으면 응시할 수 없습니다.
        </p>
        <p>
          답안, 자료 열람, 편집 시작과 종료, 붙여넣은 글자 수, 파일 변경 내역,
          도구 실행과 테스트 결과, 담당자 대화, 창 이탈과 재연결을 기록합니다.
          {!browserAssessment &&
            ' 연결한 CLI가 제공하는 질문과 최종 답변, 실행 명령·도구 입력과 결과는 민감한 부분을 가린 뒤 본문을 보관합니다. '}
          개별 키 입력, 클립보드 원문, 로그인 터미널과 인증 정보는 수집하지
          않습니다.
        </p>
        <details className="grid gap-2">
          <summary className="cursor-pointer font-semibold">
            AI에 보내는 자료와 도구별 차이
          </summary>
          <div className="mt-2 grid gap-2">
            <p>
              웹 평가에서는 이번 질문과 선택한 자료만 크래프톤의 RAON에
              보냅니다. 가상환경에서 RAON을 선택하면 질문과 최근 대화, 필요한
              작업 파일도 전송합니다. 스핑크스는 질문과 답변, 도구 결과와
              제공사가 보고한 사용량을 보관합니다.
            </p>
            <p>
              Antigravity·Codex·Claude Code는 공식 연결을 통해 받은 이번 풀이의
              질문과 최종 답변, 도구별 입력과 실행 결과를 기록합니다. 터미널
              화면 전체, 이전 대화 파일, 내부 추론은 수집하지 않습니다. 제공사가
              보내지 않은 내용은 복원하지 않습니다.
            </p>
            <p>
              Pi는 스핑크스 서버를 거쳐 선택한 모델을 부릅니다. 질문과 최근
              대화, AI가 읽은 작업 파일과 명령 결과를 모델에 보냅니다. 질문과
              답변, 실행 명령, 파일 수정 요청, 모델 호출마다의 사용량과 재시도,
              하위 에이전트가 한 일을 기록합니다. 명령 결과는 테스트 요약만
              보관합니다.
            </p>
            {!browserAssessment && (
              <p>
                담당자 문의는 등록된 안내를 찾기 위해 질문과 주제 목록을
                OpenAI에 보낼 수 있습니다. 평가에는 응시자가 직접 한 질문을
                사용합니다. OfficeAgent 문서 질의응답 과제에서는 서술형 질문을
                준비할 때 담당자와 나눈 대화와 내가 보낸 요청을, 채점할 때는
                대화와 제출한 Python 코드, 서술형 답안을 OpenAI에 보냅니다.
                복기에는 이 풀이의 모든 세션에 기록된 사용자 요청과 AI·담당자
                답변, 대화 순서를 함께 보내 전체 요약과 요청별 피드백을
                만듭니다.
              </p>
            )}
            <p>
              개인정보나 비밀키를 입력하지 마세요. 필요한 기록은 AWS 서울 리전에
              보관하며 기업에 원문을 일괄 제공하지 않습니다. 확인되지 않은
              행동은 평가 근거로 추정하지 않습니다.
            </p>
          </div>
        </details>
        <p>
          포기하거나 미완료로 끝난 응시의 작업 파일과 기록은 삭제합니다. 완료한
          제출물은 회원 탈퇴 시까지 보관합니다. 완료한 응시의 행동 기록 보관
          기한은 아직 확정되지 않았습니다.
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
        선택에 동의하지 않아도 평가 리포트를 받을 수 있습니다. 학습용 사본은
        자동으로 만들지 않습니다. 내 활동의 내 정보에서 철회할 수 있어요. 공급사
        이용 조건을 확인하기 전에는 AI 답변과 파생 자료를 학습에 사용하지
        않습니다.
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
