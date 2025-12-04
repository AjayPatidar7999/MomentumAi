import { Controller, Post, Body, Logger, HttpCode, HttpStatus, Inject, forwardRef } from '@nestjs/common';
import { RecallService } from './recall.service';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { MeetingsService } from '../meetings/meetings.service';
import { ApiResponse } from '../common/dto/api-response.dto';
import { MESSAGES } from '../common/constants/messages';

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
    @ApiOperation({ summary: 'Handle Recall.ai webhooks' })
    @HttpCode(HttpStatus.OK)
    async handleWebhook(@Body() payload: any) {
        this.logger.log(`Received webhook event: ${payload.event}`);
        this.logger.log(`Webhook payload: ${JSON.stringify(payload)}`);

        if (payload.event === 'meeting.ended' || payload.event === 'bot.call_ended') {
            const botId = payload.data.bot_id || payload.data.bot?.id;

            if (!botId) {
                this.logger.error('Could not extract botId from payload');
                return;
            }
            this.logger.log(`Meeting ended: ${botId}. Updating status...`);
            await this.meetingsService.updateStatus(botId, 'ended');
        }

        if (payload.event === 'transcript.done') {
            const botId = payload.data.bot?.id;
            const transcriptId = payload.data.transcript?.id;

            if (!botId || !transcriptId) {
                this.logger.error('Could not extract botId or transcriptId from payload');
                return;
            }
            this.logger.log(`Transcript done: ${transcriptId} for bot ${botId}. Saving...`);
            await this.transcriptionQueue.add('save-transcript', { botId, transcriptId });
        }

        return new ApiResponse(HttpStatus.OK, MESSAGES.WEBHOOK_RECEIVED, { received: true });
    }
}
