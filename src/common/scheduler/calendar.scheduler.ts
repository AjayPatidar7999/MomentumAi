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
    private readonly activeMeetingStatuses = ['scheduled', 'joining', 'in_call', 'recording'];

    constructor(
        private readonly usersService: UsersService,
        private readonly meetingsService: MeetingsService,
        private readonly sqsService: SqsService,
        private readonly configService: ConfigService,
        @Inject('SUPABASE_ADMIN_CLIENT') private readonly supabase: SupabaseClient,
    ) { }

    private logStructured(level: 'log' | 'warn' | 'error', event: string, data: Record<string, unknown> = {}) {
        const payload = {
            component: 'calendar_scheduler',
            event,
            timestamp: new Date().toISOString(),
            ...data,
        };

        this.logger[level](JSON.stringify(payload));
    }

    private logMetric(name: string, value: number, dimensions: Record<string, string> = {}) {
        this.logStructured('log', 'metric', {
            metric_name: name,
            metric_value: value,
            metric_dimensions: dimensions,
        });
    }

    private async recoverStaleLocks(now: Date) {
        const staleBefore = new Date(now.getTime() - 15 * 60000).toISOString();
        const recentlyRelevantEndTime = new Date(now.getTime() - 30 * 60000).toISOString();

        const { data: staleEvents, error } = await this.supabase
            .from('calendar_events')
            .select('id, user_id, google_event_id, meet_link, bot_launched_at, start_time, end_time')
            .not('bot_launched_at', 'is', null)
            .lte('bot_launched_at', staleBefore)
            .gte('end_time', recentlyRelevantEndTime);

        if (error) {
            this.logStructured('error', 'stale_lock_scan_failed', { message: error.message });
            return;
        }

        if (!staleEvents || staleEvents.length === 0) {
            this.logMetric('stale_lock_candidates', 0);
            return;
        }

        // Batch-fetch all active meetings for the user+event combinations (eliminate N+1)
        const userIds = [...new Set(staleEvents.map(e => e.user_id))];
        const { data: activeMeetings, error: meetingsError } = await this.supabase
            .from('meetings')
            .select('id, user_id, google_event_id, meeting_url, status')
            .in('user_id', userIds)
            .in('status', this.activeMeetingStatuses);

        if (meetingsError) {
            this.logStructured('error', 'stale_lock_batch_lookup_failed', { message: meetingsError.message });
            return;
        }

        // Build lookup maps for O(1) dedup checks
        const meetingsByEventKey = new Map<string, { id: string; status: string }>();
        const meetingsByUrlKey = new Map<string, { id: string; status: string }>();
        for (const m of (activeMeetings || [])) {
            if (m.google_event_id) {
                meetingsByEventKey.set(`${m.user_id}:${m.google_event_id}`, { id: m.id, status: m.status });
            }
            if (m.meeting_url) {
                meetingsByUrlKey.set(`${m.user_id}:${m.meeting_url}`, { id: m.id, status: m.status });
            }
        }

        let recoveredCount = 0;
        const resetIds: string[] = [];

        for (const event of staleEvents) {
            const eventKey = event.google_event_id ? `${event.user_id}:${event.google_event_id}` : null;
            const urlKey = event.meet_link ? `${event.user_id}:${event.meet_link}` : null;

            const existingMeeting = (eventKey && meetingsByEventKey.get(eventKey))
                || (urlKey && meetingsByUrlKey.get(urlKey))
                || null;

            if (existingMeeting) {
                this.logStructured('log', 'stale_lock_kept', {
                    calendar_event_id: event.id,
                    google_event_id: event.google_event_id,
                    meeting_id: existingMeeting.id,
                    meeting_status: existingMeeting.status,
                });
                continue;
            }

            resetIds.push(event.id);
            recoveredCount += 1;
            this.logStructured('warn', 'stale_lock_recovered', {
                calendar_event_id: event.id,
                google_event_id: event.google_event_id,
                locked_at: event.bot_launched_at,
            });
        }

        // Batch reset all stale locks at once
        if (resetIds.length > 0) {
            const { error: resetError } = await this.supabase
                .from('calendar_events')
                .update({ bot_launched_at: null })
                .in('id', resetIds);

            if (resetError) {
                this.logStructured('error', 'stale_lock_batch_reset_failed', { message: resetError.message });
            }
        }

        this.logMetric('stale_lock_candidates', staleEvents.length);
        this.logMetric('stale_lock_recovered', recoveredCount);
    }

    // Cleanup past calendar events (Runs daily at 2 AM)
    @Cron('0 2 * * *')
    async cleanupPastEvents() {
        if (!this.supabase) return;
        this.logStructured('log', 'cleanup_started');

        try {
            const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

            const { data, error } = await this.supabase
                .from('calendar_events')
                .delete()
                .lt('end_time', oneDayAgo)
                .select('id');

            if (error) {
                this.logStructured('error', 'cleanup_failed', { message: error.message });
            } else {
                this.logStructured('log', 'cleanup_completed', { removed_count: data?.length || 0 });
                this.logMetric('cleanup_removed_events', data?.length || 0);
            }
        } catch (err) {
            this.logStructured('error', 'cleanup_crashed', { message: err.message });
        }
    }

    // Syncs Google -> DB (Runs every 5 mins at the 30-second mark to prevent overload)
    @Cron('30 */5 * * * *')
    async syncCalendars() {
        if (!this.supabase) return;
        this.logStructured('log', 'sync_dispatch_started');

        try {
            const { data: users, error } = await this.supabase
                .from('users')
                .select('id')
                .not('google_refresh_token', 'is', null);

            if (error || !users || users.length === 0) {
                this.logStructured('warn', 'sync_dispatch_skipped', {
                    message: error ? error.message : 'No users',
                    user_count: users?.length || 0,
                });
                return;
            }

            const queueUrl = this.configService.get<string>('SQS_QUEUE_URL');
            if (!queueUrl) {
                this.logStructured('error', 'sync_dispatch_missing_queue_url');
                return;
            }

            this.logStructured('log', 'sync_dispatch_enqueued', { user_count: users.length });

            // Dispatch jobs in parallel (or batch if needed)
            await Promise.all(users.map(user =>
                this.sqsService.sendMessage(queueUrl, {
                    type: 'SYNC_CALENDAR',
                    userId: user.id
                })
            ));

            this.logMetric('calendar_sync_jobs_dispatched', users.length);
        } catch (err) {
            this.logStructured('error', 'sync_dispatch_crashed', { message: err.message });
        }
    }

    // Launches Bot from DB (Runs every min at the 0-second mark)
    @Cron(CronExpression.EVERY_MINUTE)
    async checkUpcomingMeetings() {
        if (!this.supabase) return;
        this.logStructured('log', 'launcher_started');

        const now = new Date();
        await this.recoverStaleLocks(now);

        const twoMinutesAgo = new Date(now.getTime() - 2 * 60000);
        const fiveMinutesLater = new Date(now.getTime() + 5 * 60000);

        // Fetch candidate events with explicit columns (no select('*'))
        const { data: events, error } = await this.supabase
            .from('calendar_events')
            .select('id, user_id, google_event_id, meet_link, start_time, end_time')
            .gte('start_time', twoMinutesAgo.toISOString())
            .lte('start_time', fiveMinutesLater.toISOString())
            .is('bot_launched_at', null);

        if (error) {
            this.logStructured('error', 'launcher_query_failed', { message: error.message });
            return;
        }

        if (!events || events.length === 0) {
            this.logMetric('launcher_candidate_events', 0);
            return;
        }

        this.logMetric('launcher_candidate_events', events.length);

        // BATCH PRE-FETCH: Get all active meetings for candidate users in ONE query
        const candidateUserIds = [...new Set(events.map(e => e.user_id))];
        const { data: existingMeetings, error: batchError } = await this.supabase
            .from('meetings')
            .select('id, user_id, google_event_id, meeting_url, status')
            .in('user_id', candidateUserIds)
            .in('status', this.activeMeetingStatuses);

        if (batchError) {
            this.logStructured('error', 'launcher_batch_meeting_query_failed', { message: batchError.message });
            return;
        }

        // Build O(1) lookup sets for dedup
        const activeMeetingByEventKey = new Set<string>();
        const activeMeetingByUrlKey = new Map<string, string>(); // key -> meeting_id
        for (const m of (existingMeetings || [])) {
            if (m.google_event_id) {
                activeMeetingByEventKey.add(`${m.user_id}:${m.google_event_id}`);
            }
            if (m.meeting_url) {
                activeMeetingByUrlKey.set(`${m.user_id}:${m.meeting_url}`, m.id);
            }
        }

        for (const event of events) {
            try {
                // ATOMIC LOCK: Mark event as being processed BEFORE any other checks
                // This prevents race conditions between multiple cron executions
                const { data: locked, error: lockError } = await this.supabase
                    .from('calendar_events')
                    .update({ bot_launched_at: new Date().toISOString() })
                    .eq('id', event.id)
                    .is('bot_launched_at', null)  // Only update if not already processed
                    .select('id')
                    .maybeSingle();

                if (lockError) {
                    this.logStructured('error', 'launcher_lock_failed', {
                        calendar_event_id: event.id,
                        google_event_id: event.google_event_id,
                        message: lockError.message,
                    });
                    continue;
                }

                // If we couldn't acquire the lock, another process is handling this event
                if (!locked) {
                    this.logStructured('log', 'launcher_lock_skipped', {
                        calendar_event_id: event.id,
                        google_event_id: event.google_event_id,
                    });
                    continue;
                }

                // Fast in-memory dedup check (replaces per-event DB query)
                const eventKey = event.google_event_id ? `${event.user_id}:${event.google_event_id}` : null;
                const urlKey = event.meet_link ? `${event.user_id}:${event.meet_link}` : null;
                const hasExistingMeeting = (eventKey && activeMeetingByEventKey.has(eventKey))
                    || (urlKey && activeMeetingByUrlKey.has(urlKey));

                if (hasExistingMeeting) {
                    const existingId = (eventKey && activeMeetingByEventKey.has(eventKey))
                        ? `by_event_id`
                        : activeMeetingByUrlKey.get(urlKey!) || 'unknown';

                    this.logStructured('log', 'launcher_existing_meeting_found', {
                        calendar_event_id: event.id,
                        google_event_id: event.google_event_id,
                        meet_link: event.meet_link,
                        match_type: existingId,
                    });
                    continue;
                }

                // No existing meeting — create one
                this.logStructured('log', 'launcher_creating_bot', {
                    calendar_event_id: event.id,
                    google_event_id: event.google_event_id,
                    start_time: event.start_time,
                    meet_link: event.meet_link,
                });

                try {
                    const createResult = await this.meetingsService.createMeeting(
                        event.user_id,
                        event.meet_link,
                        undefined,
                        event.google_event_id,
                        event.start_time ? new Date(event.start_time) : undefined,
                        event.end_time ? new Date(event.end_time) : undefined,
                    );

                    if (createResult.statusCode >= 400) {
                        throw new Error(createResult.message);
                    }

                    // Add to in-memory set so subsequent events in this batch are deduped
                    if (event.google_event_id) {
                        activeMeetingByEventKey.add(`${event.user_id}:${event.google_event_id}`);
                    }
                    if (event.meet_link) {
                        activeMeetingByUrlKey.set(`${event.user_id}:${event.meet_link}`, 'just_created');
                    }

                    this.logMetric('launcher_bots_created', 1, { result: 'success' });
                } catch (createError) {
                    const isConflict = createError?.status === 409 || createError?.getStatus?.() === 409;

                    this.logStructured('error', 'launcher_create_failed', {
                        calendar_event_id: event.id,
                        google_event_id: event.google_event_id,
                        message: createError.message,
                        is_conflict: isConflict,
                    });
                    this.logMetric('launcher_bots_created', 1, { result: isConflict ? 'conflict' : 'failure' });

                    if (!isConflict) {
                        await this.supabase
                            .from('calendar_events')
                            .update({ bot_launched_at: null })
                            .eq('id', event.id);
                    }
                }
            } catch (err) {
                this.logStructured('warn', 'launcher_event_failed', {
                    calendar_event_id: event.id,
                    google_event_id: event.google_event_id,
                    message: err.message,
                });
            }
        }
    }
}

