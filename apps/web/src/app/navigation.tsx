'use client';

import { useRef } from 'react';
import { SymbolIcon } from './symbol';

export function Business() {
  const businessRef = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        className="business"
        aria-haspopup="dialog"
        onClick={() => {
          businessRef.current?.showModal();
        }}
      >
        <SymbolIcon name="company" size={18} />
        기업용
      </button>
      <dialog
        ref={businessRef}
        className="business-dialog"
        aria-labelledby="business-title"
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            businessRef.current?.close();
          }
        }}
      >
        <div className="modal-body">
          <button
            type="button"
            className="icon-button close"
            aria-label="닫기"
            onClick={() => businessRef.current?.close()}
          >
            <SymbolIcon name="close" size={24} />
          </button>
          <span className="eyeline">기업용 · 평가 예시</span>
          <h2 id="business-title">지원자가 직접 내린 판단을 확인하세요</h2>
          <p>게임 어뷰징 조사 도구 · 지원자 A</p>
          <div className="sample">
            <h3>자신이 정한 기준을 다시 검토했습니다</h3>
            <p>
              지원자는 AI가 만든 목록을 원본과 대조했습니다. 반복 신고가 순위에
              미치는 영향을 확인하고 AI에 집계 방식과 정렬 기준을 바꾸도록
              요청했습니다.
            </p>
          </div>
          <div className="sample">
            <h3>검증하지 않은 부분</h3>
            <p>
              운영팀은 교대할 때 이전 조사 기록이 필요했습니다. AI가 만든 도구는
              메모를 현재 브라우저에만 저장했습니다.
            </p>
            <strong>면접 질문</strong>
            <p>
              다음 근무자가 다른 PC에서 조사를 이어갈 수 있는지 어떻게
              테스트하시겠어요?
            </p>
          </div>
          <small>가상의 기록으로 구성한 기업용 리포트 예시입니다.</small>
        </div>
      </dialog>
    </>
  );
}
