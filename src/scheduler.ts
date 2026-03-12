import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { Handler } from 'aws-lambda';
import { AppModule } from './app.module';
import { CalendarScheduler } from './common/scheduler/calendar.scheduler';

let appContext: any;

async function bootstrap() {
    if (!appContext) {
        appContext = await NestFactory.createApplicationContext(AppModule);
    }

    return appContext;
}

export const handler: Handler = async (event: any) => {
    const app = await bootstrap();
    const scheduler = app.get(CalendarScheduler);
    const logger = new Logger('SchedulerHandler');
    const jobType = event?.jobType;

    logger.log(`Running scheduler job: ${jobType || 'UNKNOWN'}`);

    switch (jobType) {
        case 'SYNC_CALENDARS':
            await scheduler.syncCalendars();
            break;
        case 'CHECK_UPCOMING_MEETINGS':
            await scheduler.checkUpcomingMeetings();
            break;
        case 'CLEANUP_PAST_EVENTS':
            await scheduler.cleanupPastEvents();
            break;
        default:
            logger.warn(`Unknown scheduler job type: ${jobType}`);
    }

    return {
        statusCode: 200,
        body: JSON.stringify({ ok: true, jobType }),
    };
};
