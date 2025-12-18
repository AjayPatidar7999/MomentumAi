import { Controller, Post, Body, Logger, HttpCode, HttpStatus, Inject, forwardRef, Headers, UnauthorizedException } from '@nestjs/common';
import { RecallService } from './recall.service';
import { ConfigService } from '@nestjs/config';
import { SqsService } from '../common/sqs/sqs.service';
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
        private readonly configService: ConfigService,
        private readonly sqsService: SqsService,
        @Inject(forwardRef(() => MeetingsService)) private readonly meetingsService: MeetingsService,
    ) { }

    @Post('webhooks')
    @ApiOperation({ summary: 'Handle Recall.ai webhooks' })
    @HttpCode(HttpStatus.OK)
    async handleWebhook(@Body() body: any, @Headers('x-recall-signature') signature: string) {
        this.logger.log(`Received webhook event: ${body.event}`);
        this.logger.log(`Webhook payload: ${JSON.stringify(body)}`);

        // TODO: Validate Signature (omitted for brevity but should be there)

        if (body.event === 'meeting.ended' || body.event === 'bot.call_ended') {
            const botId = body.data.bot_id || body.data.bot?.id;

            if (!botId) {
                this.logger.error('Could not extract botId from payload');
                return;
            }
            this.logger.log(`Meeting ended: ${botId}. Updating status...`);
            await this.meetingsService.updateStatus(botId, 'ended');
        }

        if (body.event === 'transcript.done') {
            const botId = body.data.bot?.id;
            const transcriptId = body.data.transcript?.id;

            if (!botId || !transcriptId) {
                this.logger.error('Could not extract botId or transcriptId from payload');
                return;
            }
            this.logger.log(`Transcript done: ${transcriptId} for bot ${botId}. Saving...`);
            const queueUrl = this.configService.get<string>('SQS_QUEUE_URL');

            if (queueUrl) {
                this.logger.log(`Adding transcription job to SQS for bot ${botId}`);
                await this.sqsService.sendMessage(queueUrl, { botId, transcriptId });
            } else {
                this.logger.error('SQS_QUEUE_URL not configured');
            }
        }

        return new ApiResponse(HttpStatus.OK, MESSAGES.WEBHOOK_RECEIVED, { received: true });
    }
}
