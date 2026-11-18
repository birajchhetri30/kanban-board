import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { BoardsController } from './boards.controller.js';
import { BoardsService } from './boards.service.js';
import { MembersService } from './members.service.js';

@Module({
  imports: [AuthModule],
  controllers: [BoardsController],
  providers: [BoardsService, MembersService],
  exports: [BoardsService, MembersService],
})
export class BoardsModule {}
