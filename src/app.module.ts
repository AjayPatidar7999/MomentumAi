import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { UsersModule } from './modules/users/users.module';
import { CommonModule } from './common/common.module';
import { RecallModule } from './recall/recall.module';
import { MeetingsModule } from './meetings/meetings.module';
import { TranscriptionModule } from './transcription/transcription.module';
import { AiModule } from './modules/ai/ai.module';
import { CalendarScheduler } from './common/scheduler/calendar.scheduler';
import { JiraModule } from './modules/jira/jira.module';
import { SqsModule } from './common/sqs/sqs.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),

    CommonModule,
    UsersModule,
    RecallModule,
    MeetingsModule,
    TranscriptionModule,
    AiModule,
    AiModule,
    JiraModule,
    SqsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    CalendarScheduler
  ],
})
export class AppModule { }