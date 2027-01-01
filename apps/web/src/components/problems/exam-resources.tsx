interface Work {
  repo: string;
  title: string;
  submitted?: boolean;
}

// 제출물로 명시된 것만 구분한다. 공개 저장소 이름만으로 응시·합격 여부는 추정하지 않는다.
const works: Record<string, readonly Work[]> = {
  musinsa: [
    {
      repo: 'dolmaroyujinpark/musinsa-rookie-assignment-public',
      title: '2차 과제 제출본 사본',
      submitted: true,
    },
    {
      repo: 'Callein/callein-2026-musinsa-rookie7',
      title: 'FastAPI · PostgreSQL',
    },
    {
      repo: 'jaewonLeeKOR/2026-musinsa-rookie',
      title: 'Spring Boot · 동시 신청 처리',
    },
    { repo: 'toothlessdev/musinsa-rookie-2026', title: 'NestJS · SQLite' },
    {
      repo: 'sukam09/2026-musinsa-rookie',
      title: 'TypeScript · 잔여 1석 동시 신청',
    },
    {
      repo: 'jllee000/musinsa-rookie-jaelim',
      title: 'Spring Data JPA · 비관적 락',
    },
    {
      repo: 'newkimjiwon/2026-musinsa-rookie-test',
      title: 'Spring Boot · SQLite',
    },
    {
      repo: 'acceptor-gyu/2026-musinsa-rookie-second-coding-test',
      title: 'Spring Boot · 동시 요청 테스트',
    },
    { repo: 'putdata/musinsa-rookie-assignment', title: 'Spring Boot · MySQL' },
    { repo: 'HeeChanN/musinsa-rooki', title: 'Java 17 · 비관적 락' },
    {
      repo: 'jaeminlim92/musinsa-tech',
      title: '원자적 UPDATE와 ReentrantLock',
    },
    { repo: 'JJutron/musinsa-rookie', title: '학생과 강좌 이중 잠금' },
    { repo: 'Ahnjunyoung1110/musinsa-rookie', title: 'Java 17 · H2' },
    {
      repo: 'hogiljung/musinsa-ai-native',
      title: 'Kotlin · 100개 스레드 동시 신청',
    },
  ],
  'toss-scheduling': [
    {
      repo: 'gmldn9729-coder/meeting-maker',
      title: '미팅메이커',
      submitted: true,
    },
    {
      repo: 'Mydefinary/toss-designer-challenge-2026',
      title: 'MEETSYNC · 설계 문서와 답변',
      submitted: true,
    },
    {
      repo: 'daeya0406/2026-toss-pd-challenge',
      title: '일정 맞추기 · 모바일 프로토타입',
      submitted: true,
    },
    { repo: 'bobong0111/toss-challenge-2026', title: 'Toss Align' },
    { repo: 'gyumi-png/toss_project', title: 'Meeting Fit Calendar' },
    { repo: 'soobinpvrk/meeting-scheduler-flow', title: '회의 조율 화면 구현' },
    { repo: 'besoluble/toss-pd-challenge', title: '참석자 화면 설계' },
    { repo: 'juun9690-blip/test', title: '일정 충돌 조정안 제시' },
    {
      repo: 'wizzy22-lab/Toss-2026-Design-Challenge_42-',
      title: 'MeetSync · 불가 시간과 기피 시간 구분',
    },
    { repo: 'jsonpassion/miri', title: '미리 · 6인 일정 합의 프로토타입' },
  ],
  'officeagent-documents': [
    {
      repo: 'kmj-1616/officeagent-onboarding-challenge',
      title: 'FastAPI · 문서별 캐시 무효화',
    },
    {
      repo: 'pear-c/officeagent-onboarding-challenge',
      title: 'Chroma · Redis',
    },
    {
      repo: '01seok/officeagent-onboarding-challenge',
      title: 'Codex · ChromaDB',
    },
    {
      repo: 'm0304s/officeagent-onboarding-challenge',
      title: 'Redis 8 · 유사 질문 캐시',
    },
  ],
  'officeagent-migration': [
    {
      repo: 'pear-c/officeagent-devops-onboarding-challenge',
      title: 'OfficeAgent 이전 설계서',
    },
  ],
  'artinus-ocr': [
    {
      repo: 'blissful-y0/artinus-ocr',
      title: 'React Native · Google Document AI',
      submitted: true,
    },
    { repo: 'ddangtube/artinus-ocr', title: 'PaddleOCR · 온디바이스 인식' },
    { repo: 'ch9294/artinus-fe-test', title: 'Expo · 한국어·영어 인식' },
  ],
  'allra-basket': [
    {
      repo: 'lomong7807/allra-backend-assignment',
      title: 'Spring Boot · MySQL',
    },
    {
      repo: 'woo-cher/allra-backend-assignment',
      title: '장바구니와 결제 처리',
    },
  ],
};

function links(id: string, source: string) {
  switch (id) {
    case 'musinsa':
      return [
        ['시험 안내', source.replace('/PROBLEM.md', '/README.md')],
        ['과제 원문', source],
      ];
    case 'officeagent-documents':
    case 'officeagent-migration':
      return [
        ['진행 안내', source],
        ['과제 명세와 평가표', source.replace('/README.md', '/docs/PRD.md')],
      ];
    case 'postmath-meetup': {
      const file = (path: string) =>
        source.replace('/ASSIGNMENT.md', '/' + path);
      return [
        ['저장소 준비', file('README.md')],
        ['과제 명세', source],
        ['리뷰 인터뷰', file('docs/wrapup-interview.md')],
        ['회고 리포트', file('docs/wrapup-report.md')],
      ];
    }
    case 'artinus-ocr':
      return [['과제 원문과 평가표', source]];
    case 'allra-basket':
      return [
        ['개발 직군 전형과 FAQ', 'https://allrafintech.ninehire.site/process'],
        ['과제 원문과 결제 API', source],
      ];
    case 'wishket-unicommerce':
      return [
        ['IRE 관련 공고', 'https://www.wanted.co.kr/wd/374111'],
        ['과제 원문', source],
        [
          '시스템 요구사항',
          source.replace('/README.md', '/docs/specs/01-project-plan.md'),
        ],
      ];
    case 'supalead-tracking':
      return [
        [
          '관련 공고',
          'https://www.zighang.com/recruitment/026d271e-980a-4c10-8eca-062fdda0f4e7',
        ],
        ['제출 안내', source],
        ...['pipeline', 'consistency', 'sdk', 'operations', 'evolution'].map(
          (part, i) => [
            'Part ' +
              (i + 1) +
              ' · ' +
              ['파이프라인', '정합성', 'SDK', '운영', '이전'][i],
            source.replace(
              '/README.md',
              '/PART-' + (i + 1) + '-' + part + '.md',
            ),
          ],
        ),
      ];
    case 'opensurvey-list':
      return [
        ['신입 공고', 'https://career.opensurvey.io/job_posting/PS3mIgeM'],
        [
          '경력 1~3년 공고',
          'https://career.opensurvey.io/job_posting/lMM85Uxx',
        ],
        [
          'Java 과제 저장소',
          'https://github.com/opensurvey-recruit/multi-source-list-java/tree/822b7f48b2e843459bbeaf8a1250ad21a71364ec',
        ],
        [
          'Kotlin 과제 저장소',
          source.replace('/blob/', '/tree/').replace('/README.md', ''),
        ],
        ['결정 기록 양식', source.replace('/README.md', '/solution.md')],
      ];
    case 'babybilly-service':
      return [
        [
          '관련 채용 공고 · NestJS 백엔드',
          'https://zighang.com/recruitment/5c57c243-ad25-41be-a93a-b121022ad16f',
        ],
        ['백엔드 직무 요건', 'https://www.wanted.co.kr/wd/396855'],
        ['과제 원문', source],
        ['AI_REPORT.md 양식', source.replace(/README\.md$/, 'AI_REPORT.md')],
        [
          '개발 환경 · Docker Compose',
          source.replace(/README\.md$/, 'docker-compose.yml'),
        ],
      ];
    case 'toss-scheduling':
      return [
        ['챌린지 공고와 과제', source],
        ['출제팀 회고', 'https://toss.tech/article/55751'],
        [
          '참가자 포트폴리오 · Kevin Lee, Knot',
          'https://kevleedesign.com/work/knot',
        ],
      ];
    default:
      return [];
  }
}

export function ExamResources({ id, source }: { id: string; source: string }) {
  const items = works[id] ?? [];
  const resources = links(id, source);
  if (!resources.length && !items.length) return null;
  return (
    <div className="mt-6 text-cell">
      {resources.length > 0 && (
        <details className="border-t border-divider py-4">
          <summary className="cursor-pointer font-semibold">
            전형·과제 자료 {resources.length}건
          </summary>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
            {resources.map(([label, url]) => (
              <a
                key={url}
                href={url}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-blue-hover hover:underline"
              >
                {label}
              </a>
            ))}
          </div>
        </details>
      )}
      {[true, false].map((submitted) => {
        const group = items.filter((item) => !!item.submitted === submitted);
        if (!group.length) return null;
        return (
          <details
            key={String(submitted)}
            className="border-t border-divider py-4"
          >
            <summary className="cursor-pointer font-semibold">
              {submitted ? '작성자가 밝힌 제출물' : '공개 풀이'} · GitHub{' '}
              {group.length}건
            </summary>
            <ul className="mt-3 grid gap-3">
              {group.map(({ repo, title }) => (
                <li key={repo}>
                  <a
                    href={'https://github.com/' + repo}
                    target="_blank"
                    rel="noreferrer"
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 hover:underline"
                  >
                    <span>{title}</span>
                    <span className="text-caption text-muted">
                      {repo.split('/')[0]}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </details>
        );
      })}
    </div>
  );
}
