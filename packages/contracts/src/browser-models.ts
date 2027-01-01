/**
 * 응시자의 브라우저에서 돌리는 모델 파일의 SHA-256. API 서버가 이 값을 주소로 파일을 내려준다. 파일이 바뀌면 주소도
 * 바뀌므로 브라우저는 받은 파일을 계속 쓸 수 있다. 어디에서 받은 파일인지는 apps/api/src/vision/models.ts에 있다.
 */
export const BROWSER_MODELS = {
  /** 얼굴과 눈, 코, 입꼬리의 자리를 찾는 YuNet. 0.2MB. 휴대폰은 비교할 얼굴을 찾고, 컴퓨터는 웹캠의 얼굴을 센다. */
  faceDetector:
    '8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4',
  /** 얼굴을 숫자 128개로 바꾸는 SFace를 8비트로 줄인 것. 10MB */
  faceRecognizer:
    '2b0e941e6f16cc048c20aee0c8e31f569118f65d702914540f7bfdc14048d78a',
  /** 물건의 자리를 찾는 D-FINE 소를 8비트로 줄인 것. 11MB */
  objectDetector:
    '6f4343599a65e57cc299980db0cca320d7fc27e92c57d682a12fe0d7daf891db',
} as const;
export type BrowserModel = keyof typeof BROWSER_MODELS;
