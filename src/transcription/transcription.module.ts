import { Module, forwardRef } from '@nestjs/common';
import { TranscriptionService } from './transcription.service';
import { RecallModule } from '../recall/recall.module';
import { SupabaseModule } from '../common/supabase/supabase.module';
import { AiModule } from '../modules/ai/ai.module';

@Module({
  imports: [
    SupabaseModule,
    AiModule,
    forwardRef(() => RecallModule),
  ],
  providers: [TranscriptionService],
  exports: [TranscriptionService],
})
export class TranscriptionModule { }
