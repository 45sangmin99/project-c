import { Module } from '@nestjs/common';
import { FlagsModule } from '../flags/flags.module.js';
import { ProctoringModule } from '../proctoring.module.js';
import { MonitorController } from './monitor.controller.js';
import { MonitorFeed } from './monitor-feed.service.js';
import { MonitorReader } from './monitor-reader.service.js';
import { StillsService } from './stills.service.js';

/** 담당자가 여러 응시자의 현황을 한 번에 보는 기능 */
@Module({
  imports: [ProctoringModule, FlagsModule],
  controllers: [MonitorController],
  providers: [MonitorReader, MonitorFeed, StillsService],
})
export class MonitorModule {}
