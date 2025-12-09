import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { UsersService } from '../../modules/users/users.service';
// 👇 FIX 1: Corrected the import path for MeetingsService
import { MeetingsService } from '../../meetings/meetings.service'; 
import { SupabaseClient, createClient } from '@supabase/supabase-js';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class CalendarScheduler {
    private readonly logger = new Logger(CalendarScheduler.name);
    private supabase: SupabaseClient;

    constructor(
        private readonly usersService: UsersService,
        private readonly meetingsService: MeetingsService,
        private readonly configService: ConfigService,
    ) {
        // 👇 FIX 2: Added <string> and a fallback ('') to fix the type error
        const supabaseUrl = this.configService.get<string>('SUPABASE_URL') || '';
        const supabaseKey = this.configService.get<string>('SUPABASE_SERVICE_ROLE_KEY') || '';

        if (!supabaseUrl || !supabaseKey) {
            this.logger.error('Supabase URL or Service Role Key is missing. Scheduler will not work.');
            // We need to handle this gracefully, maybe by not initializing the client
            // For now, we'll let it fail during creation if env vars are missing
        }

        this.supabase = createClient(supabaseUrl, supabaseKey);
    }

    // Runs every minute
    @Cron(CronExpression.EVERY_MINUTE)
    async checkUpcomingMeetings() {
        if (!this.supabase) {
            this.logger.warn('Supabase client not initialized. Skipping cron job.');
            return;
        }

        this.logger.log('Checking for upcoming meetings...');

        // 1. Get all users who have connected their Google Calendar
        const { data: users, error } = await this.supabase
            .from('users')
            .select('id, email')
            .not('google_access_token', 'is', null);

        if (error || !users) {
            if (error) this.logger.error(`Error fetching users: ${error.message}`);
            return;
        }

        for (const user of users) {
            try {
                // 2. Fetch upcoming events for this user
                const response = await this.usersService.fetchCalendarEvents(user.id);
                const events = response.data;

                const now = new Date();
                const fiveMinutesLater = new Date(now.getTime() + 5 * 60000);

                for (const event of events) {
                    const meetingTime = new Date(event.startTime);

                    // 3. If a meeting is starting in the next 5 minutes
                    if (meetingTime > now && meetingTime <= fiveMinutesLater) {
                        
                        // 4. Check if we haven't already scheduled a bot for it
                        const { data: existing } = await this.supabase
                            .from('meetings')
                            .select('id')
                            .eq('meeting_url', event.meetLink)
                            .eq('user_id', user.id)
                            .single();

                        if (!existing) {
                            this.logger.log(`🚀 Launching bot for ${user.email} -> "${event.summary}"`);
                            
                            // 5. Launch the bot!
                            await this.meetingsService.createMeeting(user.id, event.meetLink);
                        }
                    }
                }
            } catch (err) {
                // We log the warning but continue the loop for other users
                this.logger.warn(`Could not process calendar for user ${user.id}: ${err.message}`);
            }
        }
    }
}