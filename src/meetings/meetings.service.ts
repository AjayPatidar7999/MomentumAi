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
        private readonly aiService: AiService, //
    ) { }

    // --- 1. GET DASHBOARD STATS ---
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

    // --- 2. CREATE MEETING (Updated for Robustness) ---
    async createMeeting(userId: string, meetingUrl: string): Promise<ApiResponse<any>> {
        this.logger.log(`Creating meeting for user ${userId} with URL ${meetingUrl}`);
        try {
            const bot = await this.recallService.createBot(meetingUrl, 'Momentum Bot');
            this.logger.log(`Bot created in Recall: ${bot.id}`);
            const { data, error } = await this.supabase
                .from('meetings')
                .insert({
                    user_id: userId, meeting_url: meetingUrl, bot_id: bot.id, recall_id: bot.id, status: 'scheduled',
                    summary: null, roi_score: 0, key_decisions: [], action_items: []
                }).select().single();
            if (error) {
                this.logger.error(`❌ DB Insert Failed: ${error.message} (Code: ${error.code})`);
                throw new Error(`Database Error: ${error.message}`);
            }
            return new ApiResponse(HttpStatus.CREATED, MESSAGES.MEETING_CREATED, data);
        } catch (err) {
            this.logger.error(`Create Meeting Failed: ${err.message}`);
            throw err;
        }
    }

    // --- 3. GET ALL MEETINGS ---
    async getMeetings(userId: string, filterDto: GetMeetingsFilterDto): Promise<ApiResponse<any[]>> {
        const { status, page = 1, limit = 10 } = filterDto;
        const from = (page - 1) * limit;
        const to = from + limit - 1;
        let query = this.supabase.from('meetings').select('*', { count: 'exact' }).eq('user_id', userId).order('created_at', { ascending: false }).range(from, to);
        if (status) query = query.eq('status', status);
        const { data, error, count } = await query;
        if (error) throw new Error(error.message);
        return new ApiResponse(HttpStatus.OK, MESSAGES.MEETINGS_FOUND, data, {
            page, limit, totalItems: count || 0, totalPages: Math.ceil((count || 0) / limit),
        });
    }

    // --- 4. GET MEETING BY ID (With Readable Transcript) ---
    async getMeetingById(userId: string, id: string): Promise<ApiResponse<any>> {
        const { data: meeting, error: meetingError } = await this.supabase.from('meetings').select('*').eq('id', id).eq('user_id', userId).single();
        if (meetingError || !meeting) {
            if (meetingError?.code === 'PGRST116') throw new NotFoundException(`Meeting not found`);
            throw new Error(meetingError?.message);
        }
        const { data: transcriptData } = await this.supabase.from('transcripts').select('content').eq('meeting_id', id).single();
        let readableTranscript = "No transcript available yet.";
        let rawContent = transcriptData?.content;
        if (rawContent) {
            if (Array.isArray(rawContent)) {
                readableTranscript = rawContent.map((segment: any) => `[${segment.speaker || "Unknown"}]: ${segment.words?.map((w: any) => w.text).join(' ') || segment.text}`).join('\n');
            } else if (typeof rawContent === 'string') {
                readableTranscript = rawContent;
            }
        }
        const responseData = {
            id: meeting.id, status: meeting.status, meetingUrl: meeting.meeting_url, createdAt: meeting.created_at, botId: meeting.bot_id,
            analytics: { summary: meeting.summary || "Pending...", roiScore: meeting.roi_score || 0, keyDecisions: meeting.key_decisions || [], actionItems: meeting.action_items || [] },
            transcript: { text: readableTranscript, raw: rawContent },
            recording: { video: meeting.video_recording_url, audio: meeting.audio_recording_url }
        };
        return new ApiResponse(HttpStatus.OK, MESSAGES.MEETING_FOUND, responseData);
    }

    // --- 5. UPDATE STATUS ---
    async updateStatus(botId: string, status: string) {
        await this.supabase.from('meetings').update({ status }).eq('bot_id', botId);
    }

    // --- 6. SAVE RECORDING URL ---
    async saveRecordingUrl(botId: string, url: string) {
        const { error } = await this.supabase.from('meetings').update({ video_recording_url: url, audio_recording_url: url }).eq('bot_id', botId);
        if (error) this.logger.error(`Failed to save recording URL: ${error.message}`);
        else this.logger.log(`🎥 Recording URL saved for bot ${botId}`);
    }
// --- 7. SEARCH PAST MEETINGS (Using a Robust PostgreSQL Function) ---
    async findRelevantMeeting(userId: string, query: string): Promise<any | null> {
        this.logger.log(`Performing robust search for: "${query}"`);

        // Call the new database function with the full user query
        const { data: meetings, error } = await this.supabase
            .rpc('search_meetings_robust', {
                p_user_id: userId,
                p_query: query
            });

        if (error || !meetings || meetings.length === 0) {
            if(error) this.logger.error(`Robust RPC search failed: ${error.message}`);
            return null;
        }

        // The function returns the best match first
        const mostRelevantMeetingId = meetings[0].id;
        this.logger.log(`Found most relevant meeting via robust RPC: ${mostRelevantMeetingId}`);

        const meetingDetails = await this.getMeetingById(userId, mostRelevantMeetingId);
        return meetingDetails.data;
    }
}