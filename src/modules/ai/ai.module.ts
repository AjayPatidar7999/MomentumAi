import { Module, Global, forwardRef } from '@nestjs/common';
import { AiService } from './ai.service';
import { AiController } from './ai.controller'; // <--- Import Controller
import { ConfigModule } from '@nestjs/config';
import { MeetingsModule } from '../../meetings/meetings.module'; // <--- Import MeetingsModule

@Global()
@Module({
  imports: [
    ConfigModule,
    forwardRef(() => MeetingsModule) // Use forwardRef to avoid circular dependency
  ],
  controllers: [AiController], // <--- Add Controller
  providers: [AiService],
  exports: [AiService],
})
export class AiModule {}