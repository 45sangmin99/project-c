<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## 에이전트 화면과 푸터

- Sphinx 로고, 이용약관, 개인정보처리방침, 문의하기, 저작권 문구는 공통 SiteFooter로 한 번만 렌더링하고 콘텐츠 맨 아래에 오른쪽 정렬한다.
- 왼쪽에 에이전트가 있는 내 홈과 평가 결과에서는 푸터를 오른쪽 콘텐츠 열 안에만 둔다. 화면 전체 너비로 고정하거나 대화창과 입력창 위에 겹치지 않는다.
- 전용 에이전트가 보이면 공통 도우미를 중복 표시하지 않는다. 다른 화면에서도 도우미 버튼과 열린 패널이 푸터 링크를 가리지 않게 한다.
- 한 열로 바뀌는 모바일에서는 본문 다음에 푸터를 둔다. 짧은 본문과 긴 본문 모두에서 끝까지 스크롤한 뒤 입력창과 정책 링크가 각각 눌리는지 확인한다.
