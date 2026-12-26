/**
 * 휴대폰의 브라우저에서 돌리는 모델 파일의 SHA-256. API 서버가 이 값을 주소로 파일을 내려준다. 파일이 바뀌면 주소도
 * 바뀌므로 브라우저는 받은 파일을 계속 쓸 수 있다. 어디에서 받은 파일인지는 apps/api/src/vision/models.ts에 있다.
 */
export const PHONE_MODELS = {
  /** 얼굴과 눈, 코, 입꼬리의 자리를 찾는 YuNet. 0.2MB */
  faceDetector:
    '8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4',
  /** 얼굴을 숫자 128개로 바꾸는 SFace. 39MB */
  faceRecognizer:
    '0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79',
  /** 물건의 자리를 찾는 D-FINE 소를 16비트로 줄인 것. 21MB */
  objectDetector:
    '0acee6c44082a997bb3b7a70709bcba893e63f9f8337e9a02d0345a7c0e88c1e',
} as const;
export type PhoneModel = keyof typeof PHONE_MODELS;
