import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { TranscriptionService } from './transcription/transcription.service';
import { Context, SQSEvent, SQSHandler } from 'aws-lambda';
import { Logger } from '@nestjs/common';

let appContext: any;

async function bootstrap() {
    if (!appContext) {
        appContext = await NestFactory.createApplicationContext(AppModule);
    }
    return appContext;
}

export const handler: SQSHandler = async (event: SQSEvent, context: Context) => {
    const app = await bootstrap();
    const transcriptionService = app.get(TranscriptionService);
    const logger = new Logger('WorkerHandler');

    for (const record of event.Records) {
        try {
            logger.log(`Processing SQS Message: ${record.messageId}`);
            const body = JSON.parse(record.body);

            // Expected body: { botId, transcriptId }
            if (body.botId && body.transcriptId) {
                await transcriptionService.saveTranscript(body);
            } else {
                logger.warn(`Invalid message body: ${record.body}`);
            }
        } catch (error) {
            logger.error(`Error processing message ${record.messageId}: ${error.message}`);
            // Throwing error will cause SQS to retry (DLQ logic should be handled in AWS config)
            throw error;
        }
    }
};
