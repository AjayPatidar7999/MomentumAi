import { Controller, Post, Get, Body, UseGuards, HttpStatus, Req } from '@nestjs/common';
import { JiraService } from './jira.service';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiBody } from '@nestjs/swagger';
import { SupabaseAuthGuard } from '../../common/auth/supabase-auth.guard';
import { ApiResponse } from '../../common/dto/api-response.dto';

@ApiTags('Jira')
@Controller('jira')
export class JiraController {
    constructor(private readonly jiraService: JiraService) { }

    @Get('projects')
    @ApiBearerAuth()
    @UseGuards(SupabaseAuthGuard)
    @ApiOperation({ summary: 'List available Jira Projects (Verifies credentials)' })
    async getProjects(@Req() req: any) {
        const userId = req.user.sub || req.user.id;
        const projects = await this.jiraService.getProjects(userId);
        return new ApiResponse(HttpStatus.OK, 'Projects retrieved', projects);
    }

    @Post('create')
    @ApiBearerAuth()
    @UseGuards(SupabaseAuthGuard)
    @ApiOperation({ summary: 'Manually create a Jira ticket' })
    @ApiBody({
        schema: {
            example: {
                projectKey: 'SCRUM',
                summary: 'Manual Test Ticket',
                description: 'Testing Jira integration from Momentum API'
            }
        }
    })
    async createTicket(@Req() req: any, @Body() body: { projectKey: string, summary: string, description: string }) {
        const userId = req.user.sub || req.user.id;
        const ticket = await this.jiraService.createIssue(userId, body.projectKey, body.summary, body.description);
        return new ApiResponse(HttpStatus.CREATED, 'Jira ticket created successfully', ticket);
    }
}