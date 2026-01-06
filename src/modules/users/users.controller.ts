import { Controller, Get, Post, Body, Param, UseGuards, Query, Req, HttpStatus, Patch } from '@nestjs/common';
import { UsersService } from './users.service';
import { IntegrationsService } from './integrations.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UserResponseDto } from './dto/user-response.dto';
import { LoginUserDto } from './dto/login-user.dto';
import { OAuthLoginDto } from './dto/oauth-login.dto';
import { SaveProviderTokenDto } from './dto/save-provider-token.dto';
import { JiraIntegrationDto } from './dto/jira-integration.dto';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiBody } from '@nestjs/swagger';
import { SupabaseAuthGuard } from '../../common/auth/supabase-auth.guard';
import { ApiResponse } from '../../common/dto/api-response.dto';

@ApiTags('Users')
@Controller('users')
export class UsersController {
    constructor(
        private readonly usersService: UsersService,
        private readonly integrationsService: IntegrationsService
    ) { }

    @Post('login')
    @ApiOperation({ summary: 'Login with Email/Password' })
    async login(@Body() loginUserDto: LoginUserDto): Promise<ApiResponse<any>> {
        return this.usersService.login(loginUserDto.email, loginUserDto.password);
    }

    @Get('auth/google')
    @ApiOperation({ summary: 'Get Google OAuth URL to grab tokens' })
    async googleAuth(@Query() query: OAuthLoginDto): Promise<ApiResponse<{ url: string }>> {
        return this.usersService.getOAuthLoginUrl('google', query.redirectTo);
    }

    @Get('auth/github')
    @ApiOperation({ summary: 'Get GitHub OAuth URL' })
    async githubAuth(@Query() query: OAuthLoginDto): Promise<ApiResponse<{ url: string }>> {
        return this.usersService.getOAuthLoginUrl('github', query.redirectTo);
    }

    @Post('auth/google-calendar-consent')
    @ApiBearerAuth()
    @UseGuards(SupabaseAuthGuard)
    @ApiOperation({ summary: 'Retrigger Google Calendar permissions consent' })
    async retriggerGoogleCalendarAccess(@Body('redirectTo') redirectTo?: string): Promise<ApiResponse<any>> {
        try {
            const result = await this.usersService.getOAuthLoginUrl('google', redirectTo);
            return new ApiResponse(HttpStatus.OK, 'Google Calendar consent URL generated. User needs to complete authorization.', {
                url: result.data.url,
                message: 'Redirect user to this URL to grant/regrant calendar permissions'
            });
        } catch (error) {
            return new ApiResponse(HttpStatus.BAD_REQUEST, 'Failed to generate consent URL', { error: error.message });
        }
    }

    @Post('sync-google-token')
    @ApiBearerAuth()
    @UseGuards(SupabaseAuthGuard)
    @ApiOperation({ summary: 'Save provider_token and refresh_token from browser to DB' })
    async syncGoogleToken(@Req() req: any, @Body() body: SaveProviderTokenDto): Promise<ApiResponse<any>> {
        const userId = req.user.sub || req.user.id;
        return this.usersService.saveGoogleToken(userId, body.accessToken, body.refreshToken);
    }

    @Get('manual-sync')
    @ApiBearerAuth()
    @UseGuards(SupabaseAuthGuard)
    @ApiOperation({ summary: 'Manually trigger a calendar sync to verify tokens' })
    async manualSync(@Req() req: any) {
        const userId = req.user.sub || req.user.id;
        await this.usersService.syncCalendarEvents(userId);
        return new ApiResponse(HttpStatus.OK, 'Manual sync triggered. Check terminal logs.', null);
    }

    @Get('calendar-events')
    @ApiBearerAuth()
    @UseGuards(SupabaseAuthGuard)
    @ApiOperation({ summary: 'Fetch events directly from Google API' })
    async getCalendarEvents(@Req() req: any): Promise<ApiResponse<any>> {
        const userId = req.user.sub || req.user.id;
        try {
            return await this.usersService.fetchCalendarEvents(userId);
        } catch (error) {
            if (error.message.includes('Google Calendar not connected') ||
                error.message.includes('Token missing')) {
                return new ApiResponse(HttpStatus.UNAUTHORIZED, error.message, {
                    suggestion: 'Click on sync calendar button'
                });
            }

            if (error.message.includes('Google Token Invalid') ||
                error.message.includes('Google Token Expired') ||
                error.message.includes('Google Token Refresh Failed')) {
                return new ApiResponse(HttpStatus.UNAUTHORIZED, error.message, {
                    suggestion: 'Click on sync calendor button'
                });
            }

            throw error;
        }
    }

    @Post()
    @ApiOperation({ summary: 'Create a new user' })
    async create(@Body() createUserDto: CreateUserDto): Promise<ApiResponse<UserResponseDto>> {
        return this.usersService.create(createUserDto);
    }

    @Get()
    @ApiBearerAuth()
    @UseGuards(SupabaseAuthGuard)
    @ApiOperation({ summary: 'Get all users' })
    async findAll(): Promise<ApiResponse<UserResponseDto[]>> {
        return this.usersService.findAll();
    }

    @Get(':id')
    @ApiBearerAuth()
    @UseGuards(SupabaseAuthGuard)
    @ApiOperation({ summary: 'Get user by ID' })
    async findOne(@Param('id') id: string): Promise<ApiResponse<UserResponseDto>> {
        return this.usersService.findOne(id);
    }

    // --- UPDATED: Production-Ready Settings Endpoint ---
    @Patch('settings/jira')
    @ApiBearerAuth()
    @UseGuards(SupabaseAuthGuard)
    @ApiOperation({ summary: 'Update user preferred Jira Project Key' })
    @ApiBody({
        schema: {
            type: 'object',
            properties: {
                projectKey: { type: 'string', example: 'SCRUM', description: 'The Jira Project Key (e.g., SCRUM, DEV, WEB)' }
            },
            required: ['projectKey']
        }
    })
    async setJiraProject(@Req() req: any, @Body('projectKey') projectKey: string) {
        const userId = req.user.sub || req.user.id;
        const result = await this.usersService.updateJiraProject(userId, projectKey);
        return new ApiResponse(HttpStatus.OK, 'Jira project preference updated successfully', result);
    }

    @Patch('integrations/jira')
    @ApiBearerAuth()
    @UseGuards(SupabaseAuthGuard)
    @ApiOperation({ summary: 'Update Jira Integration Credentials' })
    async updateJiraIntegration(@Req() req: any, @Body() dto: JiraIntegrationDto) {
        const userId = req.user.sub || req.user.id;
        return this.integrationsService.setJiraCredentials(userId, dto);
    }
}