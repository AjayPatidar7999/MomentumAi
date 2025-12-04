import { Injectable, Inject, Logger, forwardRef, NotFoundException, HttpStatus } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { RecallService } from '../recall/recall.service';
import { GetMeetingsFilterDto } from './dto/get-meetings-filter.dto';
import { ApiResponse } from '../common/dto/api-response.dto';
import { MESSAGES } from '../common/constants/messages';

@Injectable()
export class MeetingsService {
    private readonly logger = new Logger(MeetingsService.name);

    constructor(
        @Inject('SUPABASE_ADMIN_CLIENT') private readonly supabase: SupabaseClient,
        @Inject(forwardRef(() => RecallService)) private readonly recallService: RecallService,
    ) { }

    async createMeeting(userId: string, meetingUrl: string): Promise<ApiResponse<any>> {
        this.logger.log(`Creating meeting for user ${userId} with URL ${meetingUrl}`);

        // 1. Create Bot in Recall.ai
        const botName = 'Momentum Bot';
        const bot = await this.recallService.createBot(meetingUrl, botName);

        // 2. Store meeting in Supabase
        const { data, error } = await this.supabase
            .from('meetings')
            .insert({
                user_id: userId,
                meeting_url: meetingUrl,
                bot_id: bot.id,
                recall_id: bot.id, // Assuming same ID for now, or extract from response
                status: 'scheduled',
            })
            .select()
            .single();

        if (error) {
            this.logger.error(`Failed to create meeting in DB: ${error.message}`);
            throw new Error(error.message);
        }

        return new ApiResponse(HttpStatus.CREATED, MESSAGES.MEETING_CREATED, data);
    }

    async getMeetings(userId: string, filterDto: GetMeetingsFilterDto): Promise<ApiResponse<any[]>> {
        const { status, page = 1, limit = 10 } = filterDto;
        const from = (page - 1) * limit;
        const to = from + limit - 1;

        let query = this.supabase
            .from('meetings')
            .select('*', { count: 'exact' })
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .range(from, to);

        if (status) {
            query = query.eq('status', status);
        }

        const { data, error, count } = await query;

        if (error) {
            this.logger.error(`Failed to get meetings: ${error.message}`);
            throw new Error(error.message);
        }

        return new ApiResponse(
            HttpStatus.OK,
            MESSAGES.MEETINGS_FOUND,
            data,
            {
                page,
                limit,
                totalItems: count || 0,
                totalPages: Math.ceil((count || 0) / limit),
            }
        );
    }

    async getMeetingById(userId: string, id: string): Promise<ApiResponse<any>> {
        // 1. Fetch meeting details
        const { data: meeting, error: meetingError } = await this.supabase
            .from('meetings')
            .select('*')
            .eq('id', id)
            .eq('user_id', userId)
            .single();

        if (meetingError || !meeting) {
            if (meetingError?.code === 'PGRST116') { // Not found
                throw new NotFoundException(`Meeting with ID ${id} not found`);
            }
            this.logger.error(`Failed to get meeting: ${meetingError?.message}`);
            throw new Error(meetingError?.message);
        }

        // 2. Fetch transcript
        const { data: transcript, error: transcriptError } = await this.supabase
            .from('transcripts')
            .select('content')
            .eq('meeting_id', id)
            .single();

        // It's okay if transcript is missing (e.g. scheduled meeting)
        if (transcriptError && transcriptError.code !== 'PGRST116') {
            this.logger.warn(`Failed to get transcript for meeting ${id}: ${transcriptError.message}`);
        }

        const data = {
            ...meeting,
            transcript: transcript?.content || null,
        };

        return new ApiResponse(HttpStatus.OK, MESSAGES.MEETING_FOUND, data);
    }

    async updateStatus(botId: string, status: string) {
        const { error } = await this.supabase
            .from('meetings')
            .update({ status })
            .eq('bot_id', botId);

        if (error) {
            this.logger.error(`Failed to update meeting status: ${error.message}`);
            // Don't throw, just log
        }
    }
}
