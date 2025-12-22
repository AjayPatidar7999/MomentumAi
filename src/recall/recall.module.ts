import { Module, forwardRef } from '@nestjs/common';
import { RecallService } from './recall.service';
import { RecallController } from './recall.controller';
import { ConfigModule } from '@nestjs/config';
import { HttpModule } from '@nestjs/axios';
import { SupabaseModule } from '../common/supabase/supabase.module';
import { MeetingsModule } from '../meetings/meetings.module';
import { SqsModule } from '../common/sqs/sqs.module';


@Module({
  imports: [
    ConfigModule,
    HttpModule,
    SupabaseModule,
    SqsModule,
    forwardRef(() => MeetingsModule),
  ],
  providers: [RecallService],
  controllers: [RecallController],
  exports: [RecallService],
})
export class RecallModule { }