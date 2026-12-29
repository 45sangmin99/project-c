import {
  IconCpu,
  IconDesk,
  IconDeviceMobile,
  IconEye,
  IconFilePlus,
  IconId,
  IconLock,
  IconMessages,
  IconRotate360,
  IconUserSquare,
  IconVideo,
  IconVideoOff,
} from '@tabler/icons-react';
import type { ReactNode } from 'react';
import {
  HIDDEN_ON_ALL,
  HIDDEN_ON_DRIVER,
} from '../proctoring/identity/id-card-layout';
import { Icon } from '../ui/icon';
import { MoreDetails } from '../ui/more-details';

const RECORDED = [
  { icon: IconMessages, text: '고객과 나눈 대화' },
  { icon: IconCpu, text: 'AI 도구에 보낸 지시와 답변, 실행한 명령' },
  { icon: IconFilePlus, text: '파일을 만들고 고친 내용' },
];
const RECORDED_IN_EXAM = [
  { icon: IconVideo, text: '화면, 웹캠, 소리를 녹화한 영상' },
  { icon: IconEye, text: '창을 벗어난 시각, 모니터 추가, 얼굴 확인 결과' },
  { icon: IconUserSquare, text: '시작 전 얼굴 사진' },
  { icon: IconDeviceMobile, text: '휴대폰으로 녹화한 옆모습' },
  { icon: IconId, text: '가린 신분증 사진' },
  { icon: IconDesk, text: '책상과 휴대폰 배치 사진' },
  { icon: IconRotate360, text: '시작 전에 방을 둘러보며 찍은 영상' },
];
const NOT_RECORDED_IN_PRACTICE = {
  icon: IconVideoOff,
  text: '연습 감독의 영상과 사진은 저장하지 않습니다',
};
const NOT_SAVED = {
  icon: IconLock,
  text: 'AI 도구의 로그인 정보는 저장하지 않습니다',
};

/**
 * 감독을 하는지
 * - practice: 시험처럼 해 보지만 영상과 사진을 보내거나 저장하지 않는다
 * - exam: 화면, 웹캠, 휴대폰을 녹화하고 얼굴 사진, 신분증, 책상을 찍는다
 */
type ProctoringKind = 'off' | 'practice' | 'exam';

interface RecordNotesProps {
  readonly proctoring: ProctoringKind;
}

/** 무엇을 기록하는지 한 줄씩 보여 주고, 방법과 처리는 접어 둔다. */
export function RecordNotes({ proctoring }: RecordNotesProps) {
  const notes = [
    ...RECORDED,
    ...(proctoring === 'exam' ? RECORDED_IN_EXAM : []),
    ...(proctoring === 'practice' ? [NOT_RECORDED_IN_PRACTICE] : []),
    NOT_SAVED,
  ];
  return (
    <section>
      <h2 className="title-sub">기록하는 것</h2>
      <ul className="text-cell mt-3 grid gap-2">
        {notes.map(({ icon, text }) => (
          <li key={text} className="flex gap-[11px]">
            <Icon icon={icon} className="mt-0.5 shrink-0" />
            {text}
          </li>
        ))}
      </ul>
      <MoreDetails summary="자세히 보기" className="mt-3">
        <dl className="grid gap-3.5">
          {proctoring === 'practice' && (
            <Detail name="연습 감독">
              창을 벗어났는지, 모니터가 추가됐는지, 얼굴이 보이는지, 고개를
              옆으로 돌리고 있는지 이 컴퓨터에서만 확인해 바로 알려 드립니다.
              얼굴 사진은 이 탭에만 두고 연습이 끝나면 버립니다. 휴대폰으로 찍은
              것은 휴대폰에서 확인하고 버립니다. 휴대폰까지 켜면 연결 정보, 마친
              단계, 찾은 물건의 이름과 자리만 연습하는 동안 서버에 두었다가
              끝나면 지웁니다. 끝내지 않고 나가도 하루가 지나면 지웁니다.
            </Detail>
          )}
          {proctoring === 'exam' && (
            <>
              <Detail name="영상">
                시작하기를 누른 때부터 제출 후 질문이 끝날 때까지 녹화합니다.
                휴대폰은 끝난 것을 몇 초 늦게 알아 최대 10초 더 녹화할 수
                있습니다.
              </Detail>
              <Detail name="자동 확인">
                창이나 전체 화면을 벗어난 시각, 모니터가 추가된 시각, 웹캠에
                나온 얼굴 수, 고개를 옆으로 돌린 각도를 남깁니다. 고개를 오래
                또는 여러 번 돌리면 알리지 않고 담당자에게 표시합니다. 약
                10초마다 웹캠의 얼굴이 시작 전 얼굴 사진과 얼마나 비슷한지도 이
                컴퓨터에서 비교합니다. 비교하려고 만든 얼굴의 특징은 저장하거나
                보내지 않습니다. 결과는 표시만 하고 점수에 넣지 않습니다. 판단은
                담당자가 합니다.
              </Detail>
              <Detail name="얼굴과 신분증">
                얼굴 사진과 신분증 사진을 휴대폰에서 비교하고, 비슷한 정도를
                남깁니다. 비교하려고 만든 얼굴의 특징은 저장하거나 휴대폰 밖으로
                보내지 않습니다.
              </Detail>
              <Detail name="신분증에서 가리는 것">
                {HIDDEN_ON_ALL.join(', ')}을 휴대폰에서 검게 칠한 다음에
                올립니다. 운전면허증은 {HIDDEN_ON_DRIVER.join(', ')}도 칠합니다.
                가리기 전의 사진은 휴대폰 밖으로 나가지 않습니다.
              </Detail>
              <Detail name="책상과 배치">
                책상 사진과 휴대폰을 세운 자리에서 찍은 사진, 방을 둘러보며 찍은
                소리 없는 영상을 남깁니다. 치울 물건, 모니터, 상반신은
                휴대폰에서 자동으로 찾습니다. 치우지 않고 제출한 물건은 표시해
                둡니다.
              </Detail>
            </>
          )}
          <Detail name="AI 도구의 로그인 정보">
            작업 공간의 메모리에만 두고 디스크나 서버에 남기지 않습니다.
          </Detail>
          <Detail name="확인할 수 없는 것">
            다른 기기에서 AI를 쓴 것은 확인할 수 없습니다. 리포트에도 그렇게
            적습니다.
          </Detail>
        </dl>
      </MoreDetails>
    </section>
  );
}

interface DetailProps {
  readonly name: string;
  readonly children: ReactNode;
}

function Detail({ name, children }: DetailProps) {
  return (
    <div>
      <dt className="font-semibold text-ink">{name}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}
