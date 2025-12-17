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

    // Syncs Google -> DB (Runs every 15 mins at the 30-second mark)
    @Cron('30 */15 * * * *') //Offset by 30 seconds
    async syncCalendars() {
        if (!this.supabase) {
            this.logger.warn('[Sync Job] Supabase client not initialized, skipping.');
            return;
        }
        this.logger.log('🔄 [Sync Job] Starting...');

        try {
            const { data: users, error } = await this.supabase
                .from('users')
                .select('id, email')
                .not('google_refresh_token', 'is', null);

            if (error) {
                this.logger.error(`[Sync Job] Failed to fetch users: ${error.message}`);
                return;
            }

            if (!users || users.length === 0) {
                this.logger.log('[Sync Job] No users with Google connection to sync.');
                this.logger.log('✅ [Sync Job] Completed.');
                return;
            }

            this.logger.log(`[Sync Job] Found ${users.length} user(s) to sync.`);
            for (const user of users) {
                try {
                    await this.usersService.syncCalendarEvents(user.id);
                } catch (syncError) {
                    this.logger.error(`[Sync Job] Error syncing for user ${user.id} (${user.email}): ${syncError.message}`);
                }
            }
        } catch (err) {
            this.logger.error(`[Sync Job] FATAL CRASH: ${err.message}`);
        }
        this.logger.log('✅ [Sync Job] Completed.');
    }

    //Launches Bot from DB (Runs every min at the 0-second mark)
    @Cron(CronExpression.EVERY_MINUTE)
    async checkUpcomingMeetings() {
        if (!this.supabase) {
            this.logger.warn('[Launcher Job] Supabase client not initialized, skipping.');
            return;
        }
        this.logger.log('🚀 [Launcher Job] Checking for meetings starting soon...');

        const now = new Date();
        const fiveMinutesLater = new Date(now.getTime() + 5 * 60000);

        // Check the local `calendar_events` table
        const { data: events, error } = await this.supabase
            .from('calendar_events')
            .select('*')
            .gt('start_time', now.toISOString())
            .lte('start_time', fiveMinutesLater.toISOString());

        if (error) {
            this.logger.error(`[Launcher Job] Error fetching events: ${error.message}`);
            return;
        }

        if (!events || events.length === 0) {
            this.logger.log('🚀 [Launcher Job] No meetings to launch.');
            return;
        }

        for (const event of events) {
            try {
                // Check if a bot for this meeting already exists in the `meetings` table
                const { data: existing } = await this.supabase
                    .from('meetings')
                    .select('id')
                    .eq('meeting_url', event.meet_link)
                    .single();

                if (!existing) {
                    this.logger.log(`✅ LAUNCHING BOT for user ${event.user_id} -> "${event.summary}"`);
                    await this.meetingsService.createMeeting(event.user_id, event.meet_link);
                } else {
                     this.logger.log(`[Launcher Job] Bot already exists for "${event.summary}", skipping.`);
                }
            } catch (err) {
                this.logger.warn(`[Launcher Job] Could not launch bot for event ${event.id}: ${err.message}`);
            }
        }
    }
}