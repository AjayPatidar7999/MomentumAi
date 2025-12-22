import { Controller, Post, Body, Logger, HttpCode, HttpStatus, Inject, forwardRef } from '@nestjs/common';
import { RecallService } from './recall.service';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { MeetingsService } from '../meetings/meetings.service';
import { ApiTags, ApiOperation, ApiBody } from '@nestjs/swagger';

@ApiTags('recall')
@Controller('recall')
export class RecallController {
    private readonly logger = new Logger(RecallController.name);

    constructor(
        private readonly recallService: RecallService,
        @Inject(forwardRef(() => MeetingsService)) private readonly meetingsService: MeetingsService,
        @InjectQueue('transcription') private readonly transcriptionQueue: Queue,
    ) { }

    @Post('webhooks')
    @ApiOperation({ summary: 'Handle Recall.ai webhooks for meeting events and transcripts' })
    @ApiBody({
        schema: {
            type: 'object',
            example: {
                event: 'transcript.done',
                data: {
                    bot: { id: 'f861290e-c6c9-4d42-9e1c-04f2c3356df3' },
                    transcript: { id: 'test-transcript-123' }
                }
            }
        }
    })
    @HttpCode(HttpStatus.OK)
    async handleWebhook(@Body() body: any) {
        // 1. Basic Validation
        if (!body || typeof body !== 'object') {
            this.logger.warn('⚠️ Received empty or invalid webhook body.');
            return { received: false, error: 'Empty body' };
        }

        this.logger.log(`📥 Received Webhook Event: ${body.event}`);
        
        // 2. Safely extract Bot ID from different possible Recall payload structures
        const botId = body.data?.bot_id || body.data?.bot?.id;
        if (!botId) {
            this.logger.warn(`⚠️ No Bot ID found in payload for event: ${body.event}`);
            return { received: true, note: 'ignored_no_bot_id' };
        }

        try {
            // Logic A: Bot Joined (Scheduled -> Recording)
            if (body.event === 'bot.joined' || body.event === 'bot.recording_started') {
                this.logger.log(`🟢 Bot ${botId} is now LIVE. Updating status to recording.`);
                await this.meetingsService.updateStatus(botId, 'recording');
            }

            // Logic B: Meeting Finished (Recording -> Ended)
            if (body.event === 'meeting.ended' || body.event === 'bot.call_ended') {
                this.logger.log(`🏁 Bot ${botId} left meeting. Updating status to ended.`);
                await this.meetingsService.updateStatus(botId, 'ended');
            }

            // Logic C: Automation Trigger (Transcript Ready -> Redis Queue)
            if (body.event === 'transcript.done') {
                const transcriptId = body.data?.transcript?.id;
                if (transcriptId) {
                    this.logger.log(`📝 Transcript ready for bot ${botId}. Adding to Redis queue...`);
                    
                    // This triggers the TranscriptionProcessor (AI + Jira)
                    await this.transcriptionQueue.add('save-transcript', { 
                        botId, 
                        transcriptId 
                    });
                    
                    this.logger.log(`✅ Job added to Bull queue successfully.`);
                } else {
                    this.logger.error(`❌ transcript.done received but transcriptId is missing.`);
                }
            }

            return { received: true };

        } catch (err) {
            this.logger.error(`❌ Webhook Processing Error: ${err.message}`);
            // Still return 200 so Recall doesn't keep retrying a logic-failure event
            return { received: false, error: err.message };
        }
    }
}