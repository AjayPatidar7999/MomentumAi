import { Injectable, Logger, Inject } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { UsersService } from '../../modules/users/users.service';
import { MeetingsService } from '../../meetings/meetings.service';
import { SupabaseClient } from '@supabase/supabase-js';
import { SqsService } from '../sqs/sqs.service';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class CalendarScheduler {
    private readonly logger = new Logger(CalendarScheduler.name);

    constructor(
        private readonly usersService: UsersService,
        private readonly meetingsService: MeetingsService,
        private readonly sqsService: SqsService,
        private readonly configService: ConfigService,
        @Inject('SUPABASE_ADMIN_CLIENT') private readonly supabase: SupabaseClient,
    ) { }

    // Syncs Google -> DB (Runs every 5 mins at the 30-second mark to prevent overload)
    @Cron('30 */5 * * * *')
    async syncCalendars() {
        if (!this.supabase) return;
        this.logger.log('🔄 [Sync Job] Starting batch sync via SQS...');

        try {
            const { data: users, error } = await this.supabase
                .from('users')
                .select('id')
                .not('google_refresh_token', 'is', null);

            if (error || !users || users.length === 0) {
                this.logger.warn(`[Sync Job] Skipped: ${error ? error.message : 'No users'}`);
                return;
            }

            const queueUrl = this.configService.get<string>('SQS_QUEUE_URL');
            if (!queueUrl) {
                this.logger.error('[Sync Job] SQS_QUEUE_URL not configured!');
                return;
            }

            this.logger.log(`[Sync Job] Dispatching ${users.length} user sync jobs...`);

            // Dispatch jobs in parallel (or batch if needed)
            await Promise.all(users.map(user =>
                this.sqsService.sendMessage(queueUrl, {
                    type: 'SYNC_CALENDAR',
                    userId: user.id
                })
            ));

            this.logger.log(`✅ [Sync Job] Dispatched ${users.length} jobs.`);
        } catch (err) {
            this.logger.error(`[Sync Job] FATAL CRASH: ${err.message}`);
        }
    }

    //Launches Bot from DB (Runs every min at the 0-second mark)
    @Cron(CronExpression.EVERY_MINUTE)
    async checkUpcomingMeetings() {
        if (!this.supabase) return;
        this.logger.log('🚀 [Launcher Job] Checking for meetings starting soon...');

        const now = new Date();
        const fiveMinutesLater = new Date(now.getTime() + 5 * 60000);

        // Check local `calendar_events` table for upcoming meetings
        const { data: events, error } = await this.supabase
            .from('calendar_events')
            .select('*')
            .gt('start_time', now.toISOString())
            .lte('start_time', fiveMinutesLater.toISOString());

        if (error || !events || events.length === 0) return;

        for (const event of events) {
            try {
                // ROBUST LOCKING: Check by google_event_id (Primary) AND user_id
                let query = this.supabase
                    .from('meetings')
                    .select('id')
                    .eq('user_id', event.user_id);

                if (event.google_event_id) {
                    query = query.eq('google_event_id', event.google_event_id);
                } else {
                    query = query.eq('meeting_url', event.meet_link)
                        .gt('created_at', new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString()); // Only check recent meetings if using URL
                }

                // Use .maybeSingle() instead of .single() to handle multiple records gracefully
                const { data: existing, error: queryError } = await query.maybeSingle();

                if (queryError) {
                    this.logger.error(`[Launcher Job] Query error for event ${event.google_event_id || event.meet_link}: ${queryError.message}`);
                    continue;
                }

                if (!existing) {
                    this.logger.log(`✅ LAUNCHING BOT: ${event.summary} (${event.meet_link})`);

                    // Pass google_event_id to atomic createMeeting
                    await this.meetingsService.createMeeting(
                        event.user_id,
                        event.meet_link,
                        undefined, // userName (let service fetch it)
                        event.google_event_id
                    );

                } else {
                    this.logger.log(`[Launcher Job] Bot already exists for ${event.google_event_id || event.meet_link}, skipping.`);
                }
            } catch (err) {
                this.logger.warn(`[Launcher Job] Failed for event ${event.id}: ${err.message}`);
            }
        }
    }
}