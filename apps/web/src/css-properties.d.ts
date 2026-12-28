import 'react';

declare module 'react' {
  // style 속성에 CSS 변수를 넣을 수 있게 한다.
  interface CSSProperties {
    [name: `--${string}`]: string | number | undefined;
  }
}
