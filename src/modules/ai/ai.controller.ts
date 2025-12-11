import { Controller, Post, Body, UseGuards, Req, HttpStatus, BadRequestException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiBody } from '@nestjs/swagger';
import { SupabaseAuthGuard } from '../../common/auth/supabase-auth.guard';
import { AiService } from './ai.service';
import { ApiResponse } from '../../common/dto/api-response.dto';
import { MeetingsService } from '../../meetings/meetings.service';

@ApiTags('ai')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('ai')
export class AiController {
    constructor(
        private readonly aiService: AiService,
        private readonly meetingsService: MeetingsService
    ) {}

    @Post('chat')
    @ApiOperation({ summary: 'Ask a question to the meeting (Phase 2)' })
    @ApiBody({ schema: { type: 'object', properties: { meetingId: { type: 'string' }, question: { type: 'string' } } } })
    async chatWithMeeting(@Req() req: any, @Body() body: { meetingId: string; question: string }): Promise<ApiResponse<string>> {
        const userId = req.user.sub || req.user.id;
        const { meetingId, question } = body;

        if (!meetingId || !question) {
            throw new BadRequestException('Meeting ID and Question are required');
        }

        // 1. Get the meeting (and verify ownership)
        const meetingResponse = await this.meetingsService.getMeetingById(userId, meetingId);
        const transcript = meetingResponse.data.transcript;

        if (!transcript) {
            return new ApiResponse(HttpStatus.OK, 'No transcript available', "This meeting hasn't been transcribed yet.");
        }

        // 2. Ask AI
        const answer = await this.aiService.chatWithMeeting(transcript, question);

        return new ApiResponse(HttpStatus.OK, 'Answer generated', answer);
    }

    // ... inside the AiController class

    @Post('search')
    @ApiOperation({ summary: 'Ask a question about ANY past meeting' })
    @ApiBody({ schema: { type: 'object', properties: { query: { type: 'string' } } } })
    async searchAndChat(@Req() req: any, @Body('query') query: string): Promise<ApiResponse<string>> {
        const userId = req.user.sub || req.user.id;
        
        if (!query) throw new BadRequestException('Query is required');

        // 1. Find the most relevant past meeting
        const relevantMeeting = await this.meetingsService.findRelevantMeeting(userId, query);

        if (!relevantMeeting) {
            return new ApiResponse(HttpStatus.OK, 'No relevant meetings found', "I couldn't find any past meetings related to that topic.");
        }

        // 2. Extract the context and the question from the user's query
        // Simple split for now: "in the [meeting name] meeting, [question]"
        const question = query; // For now, we use the whole query as the question
        const transcript = relevantMeeting.transcript.raw || relevantMeeting.transcript.text;
        const meetingSummary = relevantMeeting.analytics.summary;

        // 3. Ask the AI to answer based on that specific meeting's transcript
        const answer = await this.aiService.searchPastMeetings(transcript, meetingSummary, question);

        return new ApiResponse(HttpStatus.OK, 'Answer generated from past meeting', answer);
    }
}