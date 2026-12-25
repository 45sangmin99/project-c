import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './configure-app.js';

const app = await NestFactory.create(AppModule);
configureApp(app, { hasDocs: process.env.API_DOCS === 'true' });
await app.listen(process.env.PORT ?? 4000);
