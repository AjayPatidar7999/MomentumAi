import { Module, forwardRef } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { TranscriptionService } from './transcription.service';
import { TranscriptionProcessor } from './transcription.processor';
import { RecallModule } from '../recall/recall.module';
import { AiModule } from '../modules/ai/ai.module';
import { JiraModule } from '../modules/jira/jira.module';

@Module({
  imports: [
    // Register the transcription queue
    BullModule.registerQueue({
      name: 'transcription',
    }),
    // Use forwardRef for RecallModule because it probably imports TranscriptionModule
    forwardRef(() => RecallModule),
    AiModule,
    JiraModule, // Makes JiraService available here
  ],
  providers: [TranscriptionService, TranscriptionProcessor],
  exports: [TranscriptionService],
})
export class TranscriptionModule { }