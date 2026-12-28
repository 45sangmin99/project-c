import {
  FILE_RETENTION_DAYS,
  RECORD_RETENTION_DAYS,
} from '@project-c/contracts';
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
} from '@tabler/icons-react';
import type { ReactNode } from 'react';
import {
  HIDDEN_ON_ALL,
  HIDDEN_ON_DRIVER,
} from '../proctoring/identity/id-card-layout';
import { Button } from '../ui/button';
import { Icon } from '../ui/icon';
import { MoreDetails } from '../ui/more-details';

const RECORDED = [
  { icon: IconMessages, text: '고객과 나눈 대화' },
  { icon: IconCpu, text: 'AI 도구에 보낸 지시와 답변, 실행한 명령' },
  { icon: IconFilePlus, text: '파일을 만들고 고친 내용' },
];
const RECORDED_ON_COMPUTER = [
  { icon: IconVideo, text: '화면, 웹캠, 소리를 녹화한 영상' },
  { icon: IconEye, text: '창을 벗어난 시각, 모니터 추가, 얼굴 확인 결과' },
  { icon: IconUserSquare, text: '시작 전 얼굴 사진' },
];
const RECORDED_ON_PHONE = [
  { icon: IconDeviceMobile, text: '휴대폰으로 녹화한 옆모습' },
  { icon: IconId, text: '가린 신분증 사진' },
  { icon: IconDesk, text: '책상과 휴대폰 배치 사진' },
];
const SURROUNDINGS = {
  icon: IconRotate360,
  text: '시작 전에 방을 둘러보며 찍은 영상',
};
const NOT_SAVED = {
  icon: IconLock,
  text: 'AI 도구의 로그인 정보는 저장하지 않습니다',
};

/**
 * 감독의 범위
 * - computer: 화면과 웹캠만 녹화한다. 연습에서만 고를 수 있다
 * - phone: 휴대폰, 신분증, 책상까지 기업 시험과 똑같이 한다
 */
export type ProctoringScope = 'off' | 'computer' | 'phone';

interface RecordNotesProps {
  readonly scope: ProctoringScope;
  /** 기업의 초대로 들어왔는지 */
  readonly isExam: boolean;
}

/** 무엇을 기록하는지 한 줄씩 보여 주고, 방법과 처리는 접어 둔다. */
export function RecordNotes({ scope, isExam }: RecordNotesProps) {
  const notes = [
    ...RECORDED,
    ...(scope === 'off' ? [] : RECORDED_ON_COMPUTER),
    ...(scope === 'phone' ? RECORDED_ON_PHONE : []),
    ...(scope === 'phone' && isExam ? [SURROUNDINGS] : []),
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
          {scope !== 'off' && (
            <>
              <Detail name="영상">
                시작하기를 누른 때부터 제출 후 질문이 끝날 때까지 녹화합니다.
                {scope === 'phone' &&
                  ' 휴대폰은 끝난 것을 몇 초 늦게 알아 최대 10초 더 녹화할 수 있습니다.'}
              </Detail>
              <Detail name="자동 확인">
                창{isExam && '이나 전체 화면'}을 벗어난 시각, 모니터가 추가된
                시각, 웹캠에 나온 얼굴 수를 남깁니다. 약 10초마다 웹캠의 얼굴이
                시작 전 얼굴 사진과 얼마나 비슷한지도 이 컴퓨터에서 비교합니다.
                비교하려고 만든 얼굴의 특징은 저장하거나 보내지 않습니다. 결과는
                표시만 하고 점수에 넣지 않습니다.{' '}
                {isExam
                  ? '판단은 담당자가 합니다.'
                  : '기업 시험에서는 담당자가 판단하고, 연습에서는 나만 봅니다.'}
              </Detail>
            </>
          )}
          {scope === 'phone' && (
            <>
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
                책상 사진과 휴대폰을 세운 자리에서 찍은 사진
                {isExam && ', 방을 둘러보며 찍은 소리 없는 영상'}을 남깁니다.
                치울 물건, 모니터, 상반신은 휴대폰에서 자동으로 찾습니다. 다시
                찍어도 남아 있는 물건은 표시해 둡니다.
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

interface PracticeProctoringProps {
  readonly scope: ProctoringScope;
  readonly onChange: (scope: ProctoringScope) => void;
}

/** 연습에서는 고른 사람만 감독을 켜고, 시작한 뒤에는 바꿀 수 없다. 켜는 버튼이 동의이므로 녹화, 얼굴 비교, 보관 기간은 접지 않는다. */
export function PracticeProctoring({
  scope,
  onChange,
}: PracticeProctoringProps) {
  return (
    <section
      aria-labelledby="practice-proctoring"
      className="mt-12 border-t border-line pt-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
        <h2 id="practice-proctoring" className="title-sub">
          {TITLES[scope]}
        </h2>
        {scope !== 'off' && (
          <Button onClick={() => onChange('off')}>감독 끄기</Button>
        )}
      </div>
      {scope === 'off' && (
        <p className="text-chat mt-2 max-w-[560px]">
          녹화한 영상은 나만 볼 수 있고, 영상과 사진은 {FILE_RETENTION_DAYS}일
          뒤 지웁니다.
        </p>
      )}
      {scope !== 'phone' && (
        <ul className="mt-3 divide-y divide-line-row">
          {scope === 'off' && (
            <Choice
              name="컴퓨터만"
              button="녹화에 동의하고 컴퓨터만 켜기"
              onChoose={() => onChange('computer')}
            >
              화면, 웹캠, 마이크를 녹화합니다. 시작 전 얼굴 사진과 웹캠의 얼굴이
              비슷한지 자동으로 비교합니다.
            </Choice>
          )}
          <Choice
            name="휴대폰까지 실전처럼"
            button="녹화에 동의하고 휴대폰까지 켜기"
            onChoose={() => onChange('phone')}
          >
            {scope === 'off' && '컴퓨터에 더해 '}휴대폰으로 옆모습을 녹화하고,
            신분증과 책상을 찍습니다. 신분증과 얼굴 사진도 자동으로 비교합니다.
          </Choice>
        </ul>
      )}
      <MoreDetails summary="녹화와 보관 자세히 보기" className="mt-2">
        <ul className="grid max-w-[560px] list-disc gap-1.5 ps-5">
          <li>
            창을 벗어난 시각, 모니터가 추가된 시각, 웹캠에 나온 얼굴 수도
            자동으로 확인합니다. 표시만 하고 점수에 넣지 않습니다.
          </li>
          <li>
            얼굴은 이 컴퓨터와 휴대폰에서만 비교합니다. 신분증은 가린 사진만
            올립니다.
          </li>
          <li>얼굴 사진, 신분증, 책상과 배치 확인은 건너뛸 수 있습니다.</li>
          <li>
            영상은 연습을 마친 뒤 다시 볼 수 있습니다. 시작하기 전에 찍은 사진은
            다시 보여 주지 않습니다.
          </li>
          <li>
            영상과 사진은 시작한 때부터 {FILE_RETENTION_DAYS}일, 그 밖의 기록은{' '}
            {RECORD_RETENTION_DAYS}일이 지나면 지웁니다. 연습을 마친 뒤 직접
            바로 지울 수도 있습니다.
          </li>
        </ul>
      </MoreDetails>
    </section>
  );
}

const TITLES: Readonly<Record<ProctoringScope, string>> = {
  off: '감독을 켜고 연습할 수 있어요',
  computer: '컴퓨터만 녹화하며 연습하고 있어요',
  phone: '휴대폰까지 실전처럼 연습하고 있어요',
};

interface ChoiceProps {
  readonly name: string;
  readonly button: string;
  readonly onChoose: () => void;
  readonly children: ReactNode;
}

function Choice({ name, button, onChoose, children }: ChoiceProps) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 py-3.5">
      <div className="min-w-0 flex-[1_1_300px]">
        <h3 className="font-semibold text-ink">{name}</h3>
        <p className="text-chat">{children}</p>
      </div>
      <Button onClick={onChoose}>{button}</Button>
    </li>
  );
}
