interface ExamRequirementsProps {
  readonly isProctored: boolean;
}

/** 응시하기 전에 갖춰야 하는 계정과 기기 */
export function ExamRequirements({ isProctored }: ExamRequirementsProps) {
  return (
    <section aria-labelledby="requirements-title" className="mt-18">
      <h2 id="requirements-title" className="title-page">
        미리 준비할 것
      </h2>
      <div className="mt-4 grid grid-cols-[minmax(0,7fr)_minmax(0,4fr)] gap-x-18 gap-y-6 border-t border-ink pt-5 max-lg:grid-cols-1">
        <div>
          <h3 className="title-dialog">
            AI 도구는 본인 계정과 비용으로 사용합니다
          </h3>
          <p className="mt-[7px] text-[1rem] leading-[1.7]">
            Claude Code나 Codex에 로그인할 수 있는 계정이 필요합니다. 응시하는
            동안 쓴 양은 본인 계정의 사용량에 들어갑니다. 모델은 모든 지원자에게
            같게 정해져 있습니다. Claude Code는{' '}
            <span className="whitespace-nowrap">Claude Sonnet 5.6</span>,
            Codex는 <span className="whitespace-nowrap">[Codex 모델 이름]</span>
            입니다.
          </p>
        </div>
        <div>
          <h3 className="title-sub mt-1">설치할 프로그램은 없습니다</h3>
          <p className="mt-[7px] leading-[1.7]">
            편집기와 터미널이 브라우저 안에서 열립니다.{' '}
            {isProctored
              ? '웹캠과 마이크가 있는 컴퓨터에서 Chrome이나 Edge로 응시하세요. 모니터는 한 대만 연결해 주세요. 옆모습을 찍을 휴대폰과 충전기, 휴대폰을 세워 둘 자리, 주민등록증이나 운전면허증도 필요합니다. 시작하기 전에 다른 휴대폰, 책과 공책, 메모지, 이어폰, 스마트워치, 태블릿을 치우고 책상과 방을 찍습니다. 혼자 있는 방에서 응시하세요. 전체 화면을 풀거나 웹캠에서 얼굴이 사라지면 돌아올 때까지 문제를 풀 수 없고, 제한 시간은 계속 흐릅니다.'
              : '화면이 넓은 컴퓨터에서 응시하세요.'}
          </p>
        </div>
      </div>
    </section>
  );
}
