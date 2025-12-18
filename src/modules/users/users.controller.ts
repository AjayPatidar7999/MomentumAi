import { Controller, Get, Post, Body, Param, UseGuards, Query, Req } from '@nestjs/common';
import { UsersService } from './users.service';
import { UserResponseDto } from './dto/user-response.dto';
import { LoginUserDto } from './dto/login-user.dto';
import { SaveProviderTokenDto } from './dto/save-provider-token.dto';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { SupabaseAuthGuard } from '../../common/auth/supabase-auth.guard';
import { ApiResponse } from '../../common/dto/api-response.dto';
import { LoginResponseDto } from './dto/login-response.dto';

@ApiTags('users')
@Controller('users')
export class UsersController {
    constructor(private readonly usersService: UsersService) { }

    @Post('login')
    @ApiOperation({ summary: 'Login with Email/Password to get JWT token' })
    async login(@Body() loginUserDto: LoginUserDto): Promise<ApiResponse<LoginResponseDto>> {
        return this.usersService.login(loginUserDto.email, loginUserDto.password);
    }

    @Post('sync-google-token')
    @ApiBearerAuth()
    @UseGuards(SupabaseAuthGuard)
    @ApiOperation({ summary: 'Save Google Calendar Token (Step 1)' })
    async syncGoogleToken(@Req() req: any, @Body() body: SaveProviderTokenDto): Promise<ApiResponse<any>> {
        const userId = req.user.sub || req.user.id;
        return this.usersService.saveGoogleToken(userId, body.accessToken, body.refreshToken);
    }

    @Get('calendar-events')
    @ApiBearerAuth()
    @UseGuards(SupabaseAuthGuard)
    @ApiOperation({ summary: 'Fetch Google Meet Events from Calendar (Step 2)' })
    async getCalendarEvents(@Req() req: any): Promise<ApiResponse<any>> {
        const userId = req.user.sub || req.user.id;
        return this.usersService.fetchCalendarEvents(userId);
    }

    // @Post()
    // @ApiOperation({ summary: 'Create a new user (Supabase Auth)' })
    // async create(@Body() createUserDto: CreateUserDto): Promise<ApiResponse<UserResponseDto>> {
    //     return this.usersService.create(createUserDto);
    // }

    // @Get()
    // @ApiBearerAuth()
    // @UseGuards(SupabaseAuthGuard)
    // @ApiOperation({ summary: 'List all users (Admin)' })
    // async findAll(): Promise<ApiResponse<UserResponseDto[]>> {
    //     return this.usersService.findAll();
    // }

    @Get(':id')
    @ApiBearerAuth()
    @UseGuards(SupabaseAuthGuard)
    @ApiOperation({ summary: 'Get user by ID' })
    async findOne(@Param('id') id: string): Promise<ApiResponse<UserResponseDto>> {
        return this.usersService.findOne(id);
    }
}
