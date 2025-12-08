import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule'; // 1. Import Schedule Module
import { BullModule } from '@nestjs/bull';

import { AppController } from './app.controller';
import { AppService } from './app.service';

// Feature Modules
import { UsersModule } from './modules/users/users.module';
import { CommonModule } from './common/common.module';
import { RecallModule } from './recall/recall.module';
import { MeetingsModule } from './meetings/meetings.module';
import { TranscriptionModule } from './transcription/transcription.module';
import { AiModule } from './modules/ai/ai.module';
// Scheduler
import { CalendarScheduler } from './common/scheduler/calendar.scheduler'; // 2. Import Scheduler Service

@Module({
  imports: [
    // Global Config
    ConfigModule.forRoot({ isGlobal: true }),

    // Enable Scheduling (Cron Jobs)
    ScheduleModule.forRoot(), // 3. Initialize Schedule Module

    // Redis Configuration (Updated for Localhost support)
    BullModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        redis: {
          host: configService.get('REDIS_HOST') || 'localhost',
          port: parseInt(configService.get('REDIS_PORT') || '6379'),
          // 👇 Fix: This allows connecting to Local Redis (no password) without crashing
          password: configService.get('REDIS_PASSWORD') || undefined, 
        },
      }),
      inject: [ConfigService],
    }),

    // Application Modules
    CommonModule,
    UsersModule,
    RecallModule,
    MeetingsModule,
    TranscriptionModule,
    AiModule,
  ],
  controllers: [AppController],
  providers: [
    AppService, 
    CalendarScheduler // 4. Register Scheduler Provider
  ],
})
export class AppModule { }