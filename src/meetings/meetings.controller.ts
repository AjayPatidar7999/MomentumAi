// import { Controller, Post, Body, UseGuards, Req, Get, Query, Param } from '@nestjs/common';
// import { MeetingsService } from './meetings.service';
// import { SupabaseAuthGuard } from '../common/auth/supabase-auth.guard';
// import { ApiTags, ApiOperation, ApiBearerAuth, ApiBody, ApiQuery } from '@nestjs/swagger';
// import { GetMeetingsFilterDto } from './dto/get-meetings-filter.dto';
// import { ApiResponse } from '../common/dto/api-response.dto';

// @ApiTags('meetings')
// @ApiBearerAuth()
// @UseGuards(SupabaseAuthGuard)
// @Controller('meetings')
// export class MeetingsController {
//     constructor(private readonly meetingsService: MeetingsService) { }

//     @Post()
//     @ApiOperation({ summary: 'Create a new meeting bot' })
//     @ApiBody({ schema: { type: 'object', properties: { meetingUrl: { type: 'string' } } } })
//     async createMeeting(@Req() req: any, @Body('meetingUrl') meetingUrl: string): Promise<ApiResponse<any>> {
//         // Assuming Supabase Auth populates req.user
//         const userId = req.user.sub || req.user.id;
//         return this.meetingsService.createMeeting(userId, meetingUrl);
//     }

//     @Get()
//     @ApiOperation({ summary: 'Get all meetings' })
//     @ApiQuery({ type: GetMeetingsFilterDto })
//     async findAll(@Req() req: any, @Query() filterDto: GetMeetingsFilterDto): Promise<ApiResponse<any[]>> {
//         const userId = req.user.sub;
//         return this.meetingsService.getMeetings(userId, filterDto);
//     }

//     @Get(':id')
//     @ApiOperation({ summary: 'Get meeting by ID' })
//     async findOne(@Req() req: any, @Param('id') id: string): Promise<ApiResponse<any>> {
//         const userId = req.user.sub;
//         return this.meetingsService.getMeetingById(userId, id);
//     }
// }





import { Controller, Post, Body, UseGuards, Req, Get, Query, Param } from '@nestjs/common';
import { MeetingsService } from './meetings.service';
import { SupabaseAuthGuard } from '../common/auth/supabase-auth.guard';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiBody, ApiQuery } from '@nestjs/swagger';
import { GetMeetingsFilterDto } from './dto/get-meetings-filter.dto';
import { ApiResponse } from '../common/dto/api-response.dto';
import { DashboardStatsDto } from './dto/dashboard-stats.dto'; // <--- IMPORTED

@ApiTags('meetings')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('meetings')
export class MeetingsController {
    constructor(private readonly meetingsService: MeetingsService) { }

    @Post()
    @ApiOperation({ summary: 'Create a new meeting bot (Step 4: Join Widget)' })
    @ApiBody({ schema: { type: 'object', properties: { meetingUrl: { type: 'string' } } } })
    async createMeeting(@Req() req: any, @Body('meetingUrl') meetingUrl: string): Promise<ApiResponse<any>> {
        const userId = req.user.sub || req.user.id;
        return this.meetingsService.createMeeting(userId, meetingUrl);
    }

    // --- NEW ENDPOINT (Must be before :id) ---
    @Get('stats')
    @ApiOperation({ summary: 'Get Dashboard Stats (Step 3: Dashboard Home)' })
    async getStats(@Req() req: any): Promise<ApiResponse<DashboardStatsDto>> {
        const userId = req.user.sub || req.user.id;
        return this.meetingsService.getDashboardStats(userId);
    }
    // ----------------------------------------

    @Get()
    @ApiOperation({ summary: 'Get all/recent meetings (Step 3 & 5)' })
    @ApiQuery({ type: GetMeetingsFilterDto })
    async findAll(@Req() req: any, @Query() filterDto: GetMeetingsFilterDto): Promise<ApiResponse<any[]>> {
        const userId = req.user.sub || req.user.id;
        return this.meetingsService.getMeetings(userId, filterDto);
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get meeting by ID (Step 6: Detail Page)' })
    async findOne(@Req() req: any, @Param('id') id: string): Promise<ApiResponse<any>> {
        const userId = req.user.sub || req.user.id;
        return this.meetingsService.getMeetingById(userId, id);
    }
}



