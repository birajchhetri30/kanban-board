import { Global, Module } from '@nestjs/common';
import { BoardAccessService } from './board-access.service.js';
import { BoardRoleGuard } from './roles.js';

@Global()
@Module({
  providers: [BoardAccessService, BoardRoleGuard],
  exports: [BoardAccessService, BoardRoleGuard],
})
export class AccessModule {}
