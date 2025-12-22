import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { TranscriptionService } from './transcription/transcription.service';
import { UsersService } from './modules/users/users.service';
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

            // Handle different job types
            const jobType = body.type || 'TRANSCRIPTION'; // Default to transcription for backward compatibility

            switch (jobType) {
                case 'TRANSCRIPTION':
                    if (body.botId && body.transcriptId) {
                        await transcriptionService.saveTranscript(body);
                    } else {
                        logger.warn(`Invalid TRANSCRIPTION body: ${record.body}`);
                    }
                    break;

                case 'SYNC_CALENDAR':
                    if (body.userId) {
                        const usersService = app.get(UsersService); // Dynamically get UsersService
                        await usersService.syncCalendarEvents(body.userId);
                    } else {
                        logger.warn(`Invalid SYNC_CALENDAR body: ${record.body}`);
                    }
                    break;

                default:
                    logger.warn(`Unknown job type: ${jobType}`);
            }

        } catch (error) {
            logger.error(`Error processing message ${record.messageId}: ${error.message}`);
            throw error;
        }
    }
};
