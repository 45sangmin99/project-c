# 문제 풀이용 웹 데스크톱 참고 자료

**화면 배치는 [react-ui-os 데모](https://saschb2b.github.io/react-ui-os/playground/?theme=macos)를, 개별 UI는 [macos-ui](https://ui.sylonik.se/getting-started/)를 먼저 살펴보면 좋다.** 실제 OS나 가상 머신 없이 브라우저 안에서 문제 자료와 대화를 함께 보여 줄 수 있다.

## 문제 풀이 화면에 적용하는 방법

1. 처음부터 왼쪽에 담당자 메신저, 오른쪽에 선택한 AI 도구를 열어 둔다. [기존 담당자 대화](../apps/web/src/components/solver/conversations.tsx)의 ‘인용하기’를 ‘AI 도구에 전달’로 표시하면 업무 조건을 다시 입력할 필요가 없다.
2. 바탕화면 폴더를 열면 문제 자료를 미리 보고 AI 도구에 첨부할 수 있게 한다. [풀이 저장과 제출](../apps/web/src/components/solver/workspace.tsx)은 기존 로직을 공유한다.
3. 처음에는 두 창을 고정 배치하고, 작은 화면에서는 하단 Dock으로 메신저와 AI 도구를 전환한다. 자유 배치를 지원한다면 ‘나란히 보기’로 초기 배치를 복구할 수 있게 한다.

## 화면과 동작을 참고할 프로젝트

| 원본 저장소 | 데모 · 라이선스 | 참고할 부분 |
| --- | --- | --- |
| [saschb2b/react-ui-os](https://github.com/saschb2b/react-ui-os) | [데모](https://saschb2b.github.io/react-ui-os/playground/?theme=macos) · [MIT](https://saschb2b.github.io/react-ui-os/) | 메뉴 막대와 Dock 사이에 두 창을 좌우로 정렬하는 예시가 있다. 조사 시점에 [desktop 패키지](https://github.com/saschb2b/react-ui-os/blob/main/packages/desktop/package.json)가 `private: true`이고 npm 조회에서도 404가 반환돼 화면 참고용으로 추천한다. |
| [LikhithSP/MacOS-Web-Simulator](https://github.com/LikhithSP/MacOS-Web-Simulator) | [데모](https://macinweb.netlify.app/) · [MIT](https://github.com/LikhithSP/MacOS-Web-Simulator/blob/main/LICENSE) | 상단 메뉴 막대, 바탕화면 폴더, Finder의 목록·격자 보기, Dock의 실행·최소화 표시가 한 화면에 있다. [React 19 환경](https://github.com/LikhithSP/MacOS-Web-Simulator/blob/main/package.json)에서 [창 이동과 크기 조절](https://github.com/LikhithSP/MacOS-Web-Simulator/blob/main/src/components/AppWindow.jsx)에 `react-rnd`를 쓴다. |
| [PuruVJ/macos-web](https://github.com/PuruVJ/macos-web) | [데모](https://macos-web.app/) · [MIT](https://github.com/PuruVJ/macos-web/blob/main/LICENSE) | Svelte로 구현한 macOS Monterey 스타일의 화면이다. 상단 메뉴와 Dock 배치, [창 제목 표시줄의 드래그와 최대화 동작](https://github.com/PuruVJ/macos-web/blob/main/src/components/Desktop/Window/Window.svelte)을 참고한다. |
| [Renovamen/playground-macos](https://github.com/Renovamen/playground-macos) | [데모](https://portfolio.zxh.me/) · [MIT](https://github.com/Renovamen/playground-macos/blob/main/LICENSE) | React로 구현한 [데스크톱](https://github.com/Renovamen/playground-macos/blob/main/src/pages/Desktop.tsx)에서 창을 Dock으로 최소화하고 다시 연다. [창 컴포넌트](https://github.com/Renovamen/playground-macos/blob/main/src/components/AppWindow.tsx)는 클릭한 창을 앞으로 가져온다. |

## 재사용할 React 컴포넌트

[sylonik/macos-ui](https://github.com/sylonik/macos-ui) · [구성 요소와 요구 사항](https://ui.sylonik.se/getting-started/) · MIT

React 19를 지원하고 [창](https://ui.sylonik.se/components/window), [Dock](https://ui.sylonik.se/components/dock), [메뉴 막대](https://ui.sylonik.se/components/menu-bar), [바탕화면 아이콘](https://ui.sylonik.se/components/desktop-icon) 소스를 골라 가져올 수 있다. Tailwind CSS가 필요하다. [현재 웹앱](../apps/web/package.json)의 CSS Modules 구성을 유지하려면 외형을 참고해 직접 스타일을 작성하는 편이 간단하다.

[bokuweb/react-rnd](https://github.com/bokuweb/react-rnd) · [Storybook 데모](https://bokuweb.github.io/react-rnd/stories/) · [MIT](https://github.com/bokuweb/react-rnd/blob/master/LICENSE)

Next.js 클라이언트 컴포넌트에서 `Rnd`의 `position`과 `size`로 창을 배치한다. `dragHandleClassName`으로 제목 표시줄만 드래그할 수 있게 하면 대화 내용을 선택할 때 창이 움직이지 않는다. `bounds="parent"`로 이동 범위를 메뉴 막대와 Dock 사이로 제한한다.

창의 앞뒤 순서, 최소화와 복원은 앱에서 관리한다. 위의 macos-ui 창에는 이미 이동과 크기 조절 기능이 있으므로 창을 직접 만들 때만 `react-rnd`를 고려한다.
