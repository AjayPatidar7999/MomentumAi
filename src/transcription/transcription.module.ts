import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { TranscriptionService } from './transcription.service';
import { RecallModule } from '../recall/recall.module';
import { TranscriptionProcessor } from './transcription.processor';
import { AiModule } from '../modules/ai/ai.module'; // <--- Import AiModule

@Module({
  imports: [
    BullModule.registerQueue({
      name: 'transcription',
    }),
    RecallModule,
    AiModule, // <--- Add AiModule here
  ],
  providers: [TranscriptionService, TranscriptionProcessor],
  exports: [BullModule],
})
export class TranscriptionModule { }
