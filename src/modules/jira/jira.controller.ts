import { Controller, Post, Get, Body, UseGuards, HttpStatus } from '@nestjs/common';
import { JiraService } from './jira.service';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiBody } from '@nestjs/swagger';
import { SupabaseAuthGuard } from '../../common/auth/supabase-auth.guard';
import { ApiResponse } from '../../common/dto/api-response.dto';

@ApiTags('jira')
@Controller('jira')
export class JiraController {
    constructor(private readonly jiraService: JiraService) {}

    @Get('projects')
    @ApiBearerAuth()
    @UseGuards(SupabaseAuthGuard)
    @ApiOperation({ summary: 'List available Jira Projects (Verifies credentials)' })
    async getProjects() {
        const projects = await this.jiraService.getProjects();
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
    async createTicket(@Body() body: { projectKey: string, summary: string, description: string }) {
        const ticket = await this.jiraService.createIssue(body.projectKey, body.summary, body.description);
        return new ApiResponse(HttpStatus.CREATED, 'Jira ticket created successfully', ticket);
    }
}