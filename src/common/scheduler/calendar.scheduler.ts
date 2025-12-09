import { Injectable, Logger, Inject } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { UsersService } from '../../modules/users/users.service';
import { MeetingsService } from '../../meetings/meetings.service';
import { SupabaseClient } from '@supabase/supabase-js';

@Injectable()
export class CalendarScheduler {
    private readonly logger = new Logger(CalendarScheduler.name);

    constructor(
        private readonly usersService: UsersService,
        private readonly meetingsService: MeetingsService,
        @Inject('SUPABASE_ADMIN_CLIENT') private readonly supabase: SupabaseClient,
    ) { }

    // 1. Sync Job: Runs every 15 minutes
    // Fetches from Google and updates local DB
    @Cron('0 */15 * * * *')
    async syncCalendars() {
        if (!this.supabase) return;

        this.logger.log('🔄 Starting Calendar Sync...');

        const { data: users, error } = await this.supabase
            .from('users')
            .select('id, email')
            .not('google_access_token', 'is', null);

        if (error || !users) {
            if (error) this.logger.error(`Error fetching users for sync: ${error.message}`);
            return;
        }

        for (const user of users) {
            await this.usersService.syncCalendarEvents(user.id);
        }

        this.logger.log('✅ Calendar Sync Completed.');
    }

    // 2. Launcher Job: Runs every minute
    // Checks local DB for meetings starting soon
    @Cron(CronExpression.EVERY_MINUTE)
    async checkUpcomingMeetings() {
        if (!this.supabase) return;

        const now = new Date();
        const fiveMinutesLater = new Date(now.getTime() + 5 * 60000);

        const { data: events, error } = await this.supabase
            .from('calendar_events')
            .select('*')
            .gt('start_time', now.toISOString())
            .lte('start_time', fiveMinutesLater.toISOString());

        if (error) {
            this.logger.error(`Error fetching upcoming events: ${error.message}`);
            return;
        }

        if (!events || events.length === 0) return;

        for (const event of events) {
            try {
                // Check if we already launched a bot for this meeting
                // We check the 'meetings' table
                const { data: existing } = await this.supabase
                    .from('meetings')
                    .select('id')
                    .eq('meeting_url', event.meet_link)
                    .eq('user_id', event.user_id)
                    .single();

                if (!existing) {
                    this.logger.log(`🚀 Launching bot for user ${event.user_id} -> "${event.summary}"`);
                    await this.meetingsService.createMeeting(event.user_id, event.meet_link);
                }
            } catch (err) {
                this.logger.warn(`Could not launch bot for event ${event.id}: ${err.message}`);
            }
        }
    }
}