import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './configure-app.js';
import { ExpiredSessionCleaner } from './proctoring/expired-session-cleaner.js';
import { FaceAnalyzer } from './proctoring/flags/face-analyzer.js';
import { RecordingStorage } from './proctoring/recording-storage.js';
import { PhoneModelsService } from './vision/phone-models.service.js';

const app = await NestFactory.create(AppModule);
configureApp(app, { hasDocs: process.env.API_DOCS === 'true' });
// DB와 저장소 없이도 켤 수 있게 한다. 감독 기능만 동작하지 않는다.
await app
  .get(RecordingStorage)
  .createLocalBucket()
  .catch((error: unknown) =>
    Logger.warn(
      `로컬 저장소에 연결하지 못했습니다. npm run db:up을 실행하세요. ${error}`,
    ),
  );
app.get(ExpiredSessionCleaner).start();
app.get(FaceAnalyzer).start();
// 휴대폰에 내려줄 모델을 뒤에서 받아 둔다. 받지 못한 이유는 기록에 남고, API는 돈다.
app
  .get(PhoneModelsService)
  .prepare()
  .catch(() => undefined);
await app.listen(process.env.PORT ?? 4000);
