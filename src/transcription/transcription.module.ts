import { Module } from '@nestjs/common';

import { BullModule } from '@nestjs/bull';
import { TranscriptionService } from './transcription.service';
import { RecallModule } from '../recall/recall.module';
import { TranscriptionProcessor } from './transcription.processor';

@Module({
  imports: [
    BullModule.registerQueue({
      name: 'transcription',
    }),
    RecallModule,
  ],
  providers: [TranscriptionService, TranscriptionProcessor],
  exports: [BullModule], // Export BullModule so other modules can inject the queue
})
export class TranscriptionModule { }
