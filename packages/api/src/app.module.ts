import { Module, ValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { AccessModule } from './access/access.module.js';
import { AuthModule } from './auth/auth.module.js';
import { BoardsModule } from './boards/boards.module.js';
import { CardsModule } from './cards/cards.module.js';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { AppConfigModule } from './config/config.module.js';
import { DatabaseModule } from './database/database.module.js';
import { LoggingModule } from './logging/logging.module.js';
import { OpsModule } from './ops/ops.module.js';
import { BoardEventsModule } from './realtime/board-events.service.js';
import { RealtimeModule } from './realtime/realtime.module.js';

@Module({
  imports: [
    AppConfigModule,
    LoggingModule,
    DatabaseModule,
    OpsModule,
    AccessModule,
    BoardEventsModule,
    AuthModule,
    BoardsModule,
    CardsModule,
    RealtimeModule,
  ],
  providers: [
    // Registered here (not in main.ts) so tests that build the app get them too.
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true, // strip unknown fields...
        forbidNonWhitelisted: true, // ...and reject requests that send them
        transform: true, // turn bodies into DTO instances (runs @Transform)
      }),
    },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule {}
