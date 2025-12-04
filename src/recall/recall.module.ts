import { Module, forwardRef } from '@nestjs/common';
import { RecallService } from './recall.service';
import { RecallController } from './recall.controller';
import { BullModule } from '@nestjs/bull';
import { MeetingsModule } from '../meetings/meetings.module';

@Module({
  imports: [
    BullModule.registerQueue({
      name: 'transcription',
    }),
    forwardRef(() => MeetingsModule),
  ],
  providers: [RecallService],
  controllers: [RecallController],
  exports: [RecallService],
})
export class RecallModule { }
