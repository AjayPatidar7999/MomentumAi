import { Controller, Post, Body, UseGuards, Req, HttpStatus, BadRequestException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiBody, ApiProperty } from '@nestjs/swagger'; // Import ApiProperty
import { SupabaseAuthGuard } from '../../common/auth/supabase-auth.guard';
import { AiService } from './ai.service';
import { ApiResponse } from '../../common/dto/api-response.dto';
import { MeetingsService } from '../../meetings/meetings.service';

// Define the response shape for stateful chat
class ChatResponse {
    @ApiProperty()
    answer: string;

    @ApiProperty({ required: false })
    sessionId?: string; // Make sessionId optional to match the service return type
}

@ApiTags('AI')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('ai')
export class AiController {
    constructor(
        private readonly aiService: AiService,
        private readonly meetingsService: MeetingsService,
    ) { }

    @Post('chat')
    @ApiOperation({ summary: 'Ask a question to a specific meeting (with backend memory)' })
    @ApiBody({
        schema: {
            type: 'object', properties: {
                meetingId: { type: 'string' },
                question: { type: 'string' },
                sessionId: { type: 'string' } // Removed 'required: false'
            }
        }
    })
    async chatWithMeeting(
        @Req() req: any,
        @Body() body: { meetingId: string; question: string; sessionId?: string }
    ): Promise<ApiResponse<ChatResponse>> {
        const userId = req.user.sub || req.user.id;
        const { meetingId, question, sessionId } = body;
        if (!meetingId || !question) throw new BadRequestException('Meeting ID and question are required');

        const result = await this.aiService.handleStatefulChat(userId, question, sessionId, { meetingId });
        return new ApiResponse(HttpStatus.OK, 'Answer generated', result);
    }

    @Post('search')
    @ApiOperation({ summary: 'Ask a question about ANY past meeting (with backend memory)' })
    @ApiBody({
        schema: {
            type: 'object', properties: {
                query: { type: 'string' },
                sessionId: { type: 'string' } // Removed 'required: false'
            }
        }
    })
    async searchAndChat(
        @Req() req: any,
        @Body() body: { query: string; sessionId?: string }
    ): Promise<ApiResponse<ChatResponse>> {
        const userId = req.user.sub || req.user.id;
        const { query, sessionId } = body;
        if (!query) throw new BadRequestException('Query is required');

        const result = await this.aiService.handleStatefulChat(userId, query, sessionId, { searchQuery: query });
        return new ApiResponse(HttpStatus.OK, 'Answer generated from past meeting', result);
    }
}