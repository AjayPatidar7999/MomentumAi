import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SQSClient, SendMessageCommand } from '@aws-sdk/client-sqs';

@Injectable()
export class SqsService {
    private readonly sqsClient: SQSClient;
    private readonly logger = new Logger(SqsService.name);

    constructor(private readonly configService: ConfigService) {
        const region = this.configService.get<string>('AWS_REGION') || 'ap-south-1';
        this.sqsClient = new SQSClient({ region });
    }

    async sendMessage(queueUrl: string, body: any, delaySeconds: number = 0) {
        try {
            const command = new SendMessageCommand({
                QueueUrl: queueUrl,
                MessageBody: JSON.stringify(body),
                DelaySeconds: delaySeconds,
            });

            const result = await this.sqsClient.send(command);
            this.logger.log(`Message sent to SQS: ${result.MessageId}`);
            return result;
        } catch (error) {
            this.logger.error(`Failed to send message to SQS: ${error.message}`, error.stack);
            throw error;
        }
    }
}
