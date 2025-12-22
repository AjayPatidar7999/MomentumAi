import { Module, forwardRef } from '@nestjs/common';

import { TranscriptionService } from './transcription.service';

import { RecallModule } from '../recall/recall.module';
import { AiModule } from '../modules/ai/ai.module';
import { JiraModule } from '../modules/jira/jira.module';

@Module({
  imports: [
    forwardRef(() => RecallModule),
    AiModule,
    JiraModule,
  ],
  providers: [TranscriptionService],
  exports: [TranscriptionService],
})
export class TranscriptionModule { }