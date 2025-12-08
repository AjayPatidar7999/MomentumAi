import { Module, forwardRef } from '@nestjs/common';
import { MeetingsService } from './meetings.service';
import { MeetingsController } from './meetings.controller';
import { RecallModule } from '../recall/recall.module';

@Module({
  imports: [forwardRef(() => RecallModule)],
  providers: [MeetingsService],
  controllers: [MeetingsController],
  exports: [MeetingsService],
})
export class MeetingsModule { }
