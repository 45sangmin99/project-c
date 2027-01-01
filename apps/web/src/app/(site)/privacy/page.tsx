import {
  FILE_RETENTION_DAYS,
  RECORD_RETENTION_DAYS,
} from '@project-c/contracts';
import type { Metadata } from 'next';
import { connection } from 'next/server';
import type { ReactNode } from 'react';
import { Fold } from '@/components/ui/fold';

export const metadata: Metadata = { title: '개인정보 처리방침' };

/** 내용을 바꾸면 이 날짜도 바꾼다. */
const EFFECTIVE_ON = '2026년 12월 30일';

/**
 * 책임자의 연락처가 없으면 처리방침으로 쓸 수 없어 내용을 보여 주지 않는다.
 * 저장하는 것이나 보관 기간을 바꾸면 이 글도 함께 고친다.
 */
export default async function PrivacyPage() {
  // 빌드할 때가 아니라 서버를 켤 때 정한 값을 읽는다.
  await connection();
  const officer = process.env.PRIVACY_OFFICER;
  return (
    <main className="container pt-10 pb-18 max-md:pt-8">
      <h1 className="title-page">개인정보 처리방침</h1>
      {officer ? (
        <Policy officer={officer} />
      ) : (
        <p className="mt-4 text-reading">
          준비하고 있습니다. 아직 게시된 문서가 없습니다.
        </p>
      )}
    </main>
  );
}

interface PolicyProps {
  readonly officer: string;
}

function Policy({ officer }: PolicyProps) {
  return (
    <div className="max-w-[760px]">
      <p className="mt-4 text-reading">
        Sphinx는 개인정보 보호법에 따라 이용자의 개인정보를 아래와 같이
        처리합니다. {EFFECTIVE_ON}부터 적용합니다.
      </p>
      <div className="mt-7 border-t border-ink">
        <Fold title="무엇을 왜 처리하나요">
          <ul className="grid list-disc gap-2 ps-5">
            <li>
              <Strong>회원:</Strong> Google이나 GitHub가 알려 준 계정 번호와
              이름, 가입한 때. 로그인하고 본인의 기록을 구별하는 데 씁니다.
              이메일은 저장하지 않습니다.
            </li>
            <li>
              <Strong>개인 연습:</Strong> 풀이와 제출한 답, 답을 평가한 결과,
              평가를 보고 정한 연습 목표, 작업 환경을 쓰면 AI와 나눈 대화,
              실행한 명령, 파일을 고친 내용. 풀이를 이어서 하고, 결과를 보여
              주고, 다음 연습을 정하는 데 씁니다. 연습의 감독 기능에서 찍은
              영상과 사진은 저장하지 않습니다.
            </li>
            <li>
              <Strong>모델 학습(선택):</Strong> 따로 동의하면 완료한 연습 기록을
              누구인지 알 수 없게 처리해 모델을 학습하는 데 씁니다. 동의하지
              않아도 불이익이 없고, 내 활동에서 언제든 철회할 수 있습니다.
            </li>
            <li>
              <Strong>기업 시험:</Strong> 지원자의 이름, 풀이와 AI와 나눈 대화,
              제출한 답과 평가 결과. 기업이 지원자의 역량을 평가하는 데 씁니다.
            </li>
            <li>
              <Strong>채용 관리:</Strong> 기업의 담당자가 적은 지원자의 이름과
              이메일, 채용 단계, 메모. 기업이 채용을 진행하는 데 씁니다.
            </li>
            <li>
              <Strong>감독하는 기업 시험:</Strong> 화면, 웹캠, 휴대폰 카메라의
              영상과 마이크로 녹음한 소리, 얼굴 사진, 주민등록번호 뒷자리와 주소
              등을 가린 신분증 사진, 책상과 방의 사진과 영상, 창을 벗어난 때,
              웹캠에 나온 얼굴 수와 고개의 각도. 부정행위가 있었는지와 본인이
              응시했는지를 확인하는 데만 씁니다.
            </li>
            <li>
              <Strong>민감정보:</Strong> 감독하는 기업 시험에서는 따로 동의를
              받아 얼굴의 특징을 비교합니다. 특징은 응시자의 기기에서만 쓰고
              저장하지 않으며, 서버에는 비슷한 정도만 남깁니다.
            </li>
            <li>
              <Strong>담당자:</Strong> 기업의 담당자가 감독 기록을 보면 계정, 본
              때, 접속 주소, 본 기록을 남깁니다. 기록을 함부로 보지 않았는지
              확인하는 데 씁니다.
            </li>
          </ul>
        </Fold>
        <Fold title="얼마나 보관하나요">
          <ul className="grid list-disc gap-2 ps-5">
            <li>
              감독 영상과 사진, 얼굴을 비교한 결과는 시험을 시작한 때부터{' '}
              {FILE_RETENTION_DAYS}일이 지나거나, 그 전에 담당자가 검토를 마치면
              폐기합니다.
            </li>
            <li>
              그 밖의 기업 시험 기록은 기업이 정해 응시 전에 알린 기간 동안
              보관합니다. 기본은 {RECORD_RETENTION_DAYS}일입니다.
            </li>
            <li>
              기업 시험에 동의하고 철회한 내역은 동의를 받았다는 사실을 증명하기
              위해, 담당자가 감독 기록을 본 내역은 법령에 따라 2년 이상
              보관합니다.
            </li>
            <li>
              회원 정보와 개인 연습 기록, 채용 관리에 적은 내용은 삭제를 요청할
              때까지 보관합니다.
            </li>
          </ul>
          <p className="mt-3">
            기간이 지난 기업 시험 기록은 서버가 한 시간마다 찾아 저장소와
            데이터베이스에서 영구히 지웁니다. 백업에 남은 사본은 백업의 보관
            기간이 지나면 없어집니다.
          </p>
        </Fold>
        <Fold title="누구와 함께 처리하나요">
          <p>
            기업 시험은 시험을 보낸 기업이 Sphinx에 맡긴 것입니다. 그 기업의
            담당자가 기록을 보며, 다른 기업은 볼 수 없습니다. 이용자의 동의나
            법률의 근거 없이 그 밖의 곳에 제공하지 않습니다. 감독 영상과 사진은
            외부 AI로 보내지 않습니다.
          </p>
          <p className="mt-3">
            서버와 저장소는 Amazon Web Services의 서울 리전을 씁니다. 이용자가
            본인 계정으로 연결한 AI 도구에 입력한 내용은 그 도구의 회사가 자기
            처리방침에 따라 처리합니다.
          </p>
        </Fold>
        <Fold title="어떤 권리가 있나요">
          <p>
            본인의 개인정보를 보거나, 고치거나, 지우거나, 처리를 멈추라고 요구할
            수 있습니다. 기업 시험은 응시 링크를 열고 처음 동의한 계정으로
            로그인하면 직접 동의를 철회하고 기록을 지울 수 있습니다. 그 밖의
            요청은 시험을 보낸 기업의 담당자나 아래 연락처로 보내 주세요. 녹화된
            영상에 목소리나 모습이 들어간 다른 사람도 요청할 수 있습니다.
          </p>
        </Fold>
        <Fold title="어떻게 보호하나요">
          <p>
            모든 전송을 암호화하고, 영상과 사진은 공개되지 않은 저장소에 둡니다.
            담당자는 자기 기업의 지원자만 볼 수 있고, 본 내역을 남깁니다.
          </p>
        </Fold>
        <Fold title="쿠키를 쓰나요">
          <p>
            로그인을 유지하고 응시자의 기기를 확인하는 데 필요한 쿠키만 씁니다.
            브라우저에서 막을 수 있지만, 그러면 로그인하거나 감독하는 시험에
            응시할 수 없습니다.
          </p>
        </Fold>
        <Fold title="개인정보 보호책임자">
          <p>{officer}</p>
          <p className="mt-3">
            침해를 신고하거나 상담하려면 개인정보침해 신고센터(국번 없이 118)를
            이용할 수 있습니다.
          </p>
        </Fold>
      </div>
    </div>
  );
}

interface StrongProps {
  readonly children: ReactNode;
}

function Strong({ children }: StrongProps) {
  return <strong className="font-[670] text-ink">{children}</strong>;
}
