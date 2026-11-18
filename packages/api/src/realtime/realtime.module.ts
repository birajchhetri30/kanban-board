import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CardsModule } from '../cards/cards.module.js';
import { BoardGateway } from './board.gateway.js';

@Module({
  imports: [AuthModule, CardsModule],
  providers: [BoardGateway],
})
export class RealtimeModule {}
