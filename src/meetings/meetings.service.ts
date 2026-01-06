import { Injectable, Inject, Logger, forwardRef, NotFoundException, HttpStatus } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { RecallService } from '../recall/recall.service';
import { GetMeetingsFilterDto } from './dto/get-meetings-filter.dto';
import { ApiResponse } from '../common/dto/api-response.dto';
import { MESSAGES } from '../common/constants/messages';
import { DashboardStatsDto } from './dto/dashboard-stats.dto';
import { AiService } from '../modules/ai/ai.service';

@Injectable()
export class MeetingsService {
    private readonly logger = new Logger(MeetingsService.name);

    constructor(
        @Inject('SUPABASE_ADMIN_CLIENT') private readonly supabase: SupabaseClient,
        @Inject(forwardRef(() => RecallService)) private readonly recallService: RecallService,
        private readonly aiService: AiService,
    ) { }

    async getDashboardStats(userId: string): Promise<ApiResponse<DashboardStatsDto>> {
        const { count: total } = await this.supabase.from('meetings').select('*', { count: 'exact', head: true }).eq('user_id', userId);
        const { count: completed } = await this.supabase.from('meetings').select('*', { count: 'exact', head: true }).eq('user_id', userId).eq('status', 'completed');
        const { count: upcoming } = await this.supabase.from('meetings').select('*', { count: 'exact', head: true }).eq('user_id', userId).in('status', ['scheduled', 'in_call', 'joining', 'recording']);

        return new ApiResponse(HttpStatus.OK, 'Stats retrieved', {
            totalMeetings: total || 0,
            completedMeetings: completed || 0,
            upcomingMeetings: upcoming || 0,
        });
    }

    // --- 2. CREATE MEETING (Updated for Robustness and Duplicate Prevention) ---
    async createMeeting(userId: string, meetingUrl: string, userName?: string, googleEventId?: string, startTime?: Date, endTime?: Date): Promise<ApiResponse<any>> {
        this.logger.log(`Creating meeting for user ${userId} with URL ${meetingUrl}, googleEventId: ${googleEventId}`);

        try {
            // Pre-check for existing meetings to prevent duplicates (only for active meetings)
            if (googleEventId) {
                const { data: existingByEvent } = await this.supabase
                    .from('meetings')
                    .select('id, status')
                    .eq('user_id', userId)
                    .eq('google_event_id', googleEventId)
                    .not('status', 'eq', 'completed')  // Allow reuse if previous meeting is completed
                    .maybeSingle();

                if (existingByEvent) {
                    this.logger.warn(`⚠️ Active meeting already exists for google_event_id ${googleEventId}, user ${userId}. Skipping creation.`);
                    return new ApiResponse(HttpStatus.OK, 'Active meeting already exists', existingByEvent);
                }
            }

            // Additional check by meeting URL for active meetings only (allow reuse after completion)
            const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
            const { data: existingByUrl } = await this.supabase
                .from('meetings')
                .select('id, status')
                .eq('user_id', userId)
                .eq('meeting_url', meetingUrl)
                .gte('created_at', oneDayAgo)
                .not('status', 'eq', 'completed')  // Allow reuse if previous meeting is completed
                .maybeSingle();

            if (existingByUrl) {
                this.logger.warn(`⚠️ Active meeting already exists for URL ${meetingUrl}, user ${userId}. Skipping creation.`);
                return new ApiResponse(HttpStatus.OK, 'Active meeting already exists', existingByUrl);
            }

            let botName = 'Momentum Assistant';
            if (userName) botName = `${userName}'s Momentum Assistant`;

            // 1. Fetch User Profile for Bot Naming (Only if name not provided)
            if (!userName) {
                const { data: user } = await this.supabase
                    .from('users')
                    .select('display_name, email')
                    .eq('id', userId)
                    .single();

                if (user) {
                    const name = user.display_name || user.email?.split('@')[0];
                    if (name) {
                        botName = `${name}'s Momentum Assistant`;
                    }
                }
            }

            let bot;
            try {
                bot = await this.recallService.createBot(meetingUrl, botName);
                this.logger.log(`Bot created in Recall: ${bot.id}`);
            } catch (recallError) {
                // Handle Recall-specific errors gracefully
                if (recallError.name === 'CREDITS_EXHAUSTED') {
                    this.logger.error(`❌ Recall credits exhausted for user ${userId}: ${recallError.message}`);
                    return new ApiResponse(
                        HttpStatus.PAYMENT_REQUIRED,
                        'Unable to create meeting bot: Account credits exhausted. Please contact support to add more credits.',
                        { error: 'CREDITS_EXHAUSTED', details: recallError.message }
                    );
                }

                if (recallError.name === 'NETWORK_ERROR') {
                    this.logger.error(`❌ Network error connecting to Recall for user ${userId}`);
                    return new ApiResponse(
                        HttpStatus.SERVICE_UNAVAILABLE,
                        'Meeting bot service temporarily unavailable due to network issues. Please try again in a few minutes.',
                        { error: 'NETWORK_ERROR' }
                    );
                }

                // Handle other Recall API errors
                this.logger.error(`❌ Recall bot creation failed for user ${userId}: ${recallError.message}`);
                return new ApiResponse(
                    HttpStatus.BAD_REQUEST,
                    `Meeting bot creation failed: ${recallError.message}`,
                    { error: 'RECALL_API_ERROR', details: recallError.message }
                );
            }

            const insertData: any = {
                user_id: userId,
                meeting_url: meetingUrl,
                bot_id: bot.id,
                recall_id: bot.id,
                status: 'scheduled',
                summary: null,
                roi_score: 0,
                key_decisions: [],
                action_items: []
            };

            if (googleEventId) insertData.google_event_id = googleEventId;
            if (startTime) insertData.start_time = startTime;
            if (endTime) insertData.end_time = endTime;

            // Try insert first, handle constraint violation for active meetings
            const { data, error } = await this.supabase
                .from('meetings')
                .insert(insertData)
                .select()
                .single();

            if (error) {
                // Handle duplicate key constraint violation gracefully
                if (error.code === '23505') { // PostgreSQL unique violation
                    this.logger.warn(`⚠️ Duplicate meeting detected during insert. Checking if existing meeting is active.`);

                    // Find the existing meeting to check its status
                    const { data: existing } = await this.supabase
                        .from('meetings')
                        .select('*')
                        .eq('user_id', userId)
                        .eq('google_event_id', googleEventId || '')
                        .not('status', 'eq', 'completed')
                        .maybeSingle();

                    if (existing) {
                        return new ApiResponse(HttpStatus.OK, 'Active meeting already exists', existing);
                    } else {
                        // This shouldn't happen if our pre-checks work correctly
                        this.logger.error(`Unexpected constraint violation - no active meeting found`);
                        throw new Error(`Unexpected duplicate constraint violation`);
                    }
                }

                this.logger.error(`❌ DB Insert Failed: ${error.message} (Code: ${error.code})`);
                throw new Error(`Database Error: ${error.message}`);
            }

            this.logger.log(`✅ Meeting created successfully: ${data.id}`);
            return new ApiResponse(HttpStatus.CREATED, MESSAGES.MEETING_CREATED, data);
        } catch (err) {
            this.logger.error(`Create Meeting Failed: ${err.message}`);
            throw err;
        }
    }

    async getMeetings(userId: string, filterDto: GetMeetingsFilterDto): Promise<ApiResponse<any[]>> {
        const { status, page = 1, limit = 10 } = filterDto;
        const from = (page - 1) * limit;
        const to = from + limit - 1;
        let query = this.supabase.from('meetings').select('*', { count: 'exact' }).eq('user_id', userId).order('created_at', { ascending: false }).range(from, to);
        if (status) query = query.eq('status', status);
        const { data, error, count } = await query;
        if (error) throw new Error(error.message);
        return new ApiResponse(HttpStatus.OK, MESSAGES.MEETINGS_FOUND, data, { page, limit, totalItems: count || 0, totalPages: Math.ceil((count || 0) / limit) });
    }

    async getMeetingById(userId: string, id: string): Promise<ApiResponse<any>> {
        const { data: meeting, error: meetingError } = await this.supabase.from('meetings').select('*').eq('id', id).eq('user_id', userId).single();
        if (meetingError || !meeting) throw new NotFoundException(`Meeting not found`);

        const { data: transcriptData } = await this.supabase.from('transcripts').select('content').eq('meeting_id', id).single();
        let readableTranscript = "No transcript available yet.";
        let rawContent = transcriptData?.content;
        if (Array.isArray(rawContent)) {
            readableTranscript = rawContent.map((s: any) => `[${s.speaker || s.participant?.name || "Unknown"}]: ${s.text || ''}`).join('\n');
        }
        return new ApiResponse(HttpStatus.OK, MESSAGES.MEETING_FOUND, { ...meeting, transcript: { text: readableTranscript, raw: rawContent } });
    }

    async updateStatus(botId: string, status: string) {
        await this.supabase.from('meetings').update({ status, updated_at: new Date() }).eq('bot_id', botId);
    }

   async findRelevantMeeting(userId: string, query: string): Promise<any | null> {
        this.logger.log(`Performing robust search for: "${query}"`);

        // 1. Search the Database (Your SQL function handles the heavy lifting)
        const { data: meetings, error } = await this.supabase
            .rpc('search_meetings_robust', { p_user_id: userId, p_query: query });

        if (error || !meetings || meetings.length === 0) {
            if (error) this.logger.error(`Search failed: ${error.message}`);
            return null;
        }

        // 2. Fetch the SINGLE best match (Highest Rank)
        const bestMatchId = meetings[0].id;
        this.logger.log(`Found best match: ${bestMatchId}. Fetching full details...`);
        
        const result = await this.getMeetingById(userId, bestMatchId);
        const meeting = result.data;

        if (!meeting) return null;

        // 3. Construct "Rich Context" from ALL columns
        // This ensures the AI sees Action Items, Participants, Decisions, etc.
        // regardless of what the Prompt template expects.

        const participants = meeting.participants?.names?.join(', ') || 'Unknown';
        const count = meeting.participants?.count || 0;
        
        // Handle Action Items (might be strings or objects depending on your data version)
        const actionItems = meeting.analytics?.action_items?.map((item: any) => 
            typeof item === 'string' ? `- ${item}` : `- ${item.task} (Owner: ${item.owner})`
        ).join('\n') || 'None';

        const keyDecisions = meeting.analytics?.key_decisions?.length 
            ? `- ${meeting.analytics.key_decisions.join('\n- ')}` 
            : 'None';

        // 4. Create a Master Summary Block
        const richSummary = `
        [MEETING METADATA]
        Title: ${meeting.meeting_title || 'Untitled Meeting'}
        Date: ${meeting.created_at}
        Status: ${meeting.status}
        Host: ${meeting.host_name || 'Unknown'}
        Duration: ${meeting.meeting_duration || 'Unknown'}
        Participants (${count}): ${participants}

        [KEY DECISIONS]
        ${keyDecisions}

        [ACTION ITEMS & TASKS]
        ${actionItems}

        [EXECUTIVE SUMMARY]
        ${meeting.analytics?.summary || 'No summary text available.'}
        `;

        // 5. Inject this Rich Context into the object
        // The AiService looks at 'analytics.summary', so we put the full data there.
        if (!meeting.analytics) meeting.analytics = {};
        meeting.analytics.summary = richSummary;

        return meeting;
    }

    async getMeetingByBotId(botId: string) {
        return this.supabase.from('meetings').select('*').eq('bot_id', botId).single();
    }
}