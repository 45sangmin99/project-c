import { Module } from '@nestjs/common';
import { ProctoringModule } from '../proctoring.module.js';
import { MonitorController } from './monitor.controller.js';
import { MonitorService } from './monitor.service.js';

/** 담당자가 여러 응시자의 현황을 한 번에 보는 기능 */
@Module({
  imports: [ProctoringModule],
  controllers: [MonitorController],
  providers: [MonitorService],
})
export class MonitorModule {}
