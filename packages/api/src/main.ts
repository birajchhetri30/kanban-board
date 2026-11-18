import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { AppConfig } from './config/app-config.service.js';

// Logs written during startup are held until the JSON logger is ready.
const app = configureApp(await NestFactory.create(AppModule, { bufferLogs: true }));
await app.listen(app.get(AppConfig).get('PORT'));
