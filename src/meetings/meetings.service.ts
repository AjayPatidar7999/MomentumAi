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

    async createMeeting(userId: string, meetingUrl: string): Promise<ApiResponse<any>> {
        this.logger.log(`Creating meeting for user ${userId} with URL ${meetingUrl}`);
        try {
            // 1. Fetch user's display name for Bot Branding
            const { data: user } = await this.supabase.from('users').select('display_name').eq('id', userId).single();
            const botDisplayName = `Momentum (${user?.display_name || 'User'})`;

            // 2. Create Recall bot with the dynamic name
            const bot = await this.recallService.createBot(meetingUrl, botDisplayName);
            
            this.logger.log(`Bot created in Recall: ${bot.id}`);
            const { data, error } = await this.supabase
                .from('meetings')
                .insert({
                    user_id: userId, meeting_url: meetingUrl, bot_id: bot.id, recall_id: bot.id, status: 'scheduled'
                }).select().single();
            if (error) throw new Error(`Database Error: ${error.message}`);
            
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
        const { data: meetings, error } = await this.supabase.rpc('search_meetings_robust', { p_user_id: userId, p_query: query });
        if (error || !meetings || meetings.length === 0) return null;
        const meetingDetails = await this.getMeetingById(userId, meetings[0].id);
        return meetingDetails.data;
    }

    async getMeetingByBotId(botId: string) {
        return this.supabase.from('meetings').select('*').eq('bot_id', botId).single();
    }
}