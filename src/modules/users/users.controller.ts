import { Controller, Get, Post, Body, Param, UseGuards } from '@nestjs/common';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UserResponseDto } from './dto/user-response.dto';
import { LoginUserDto } from './dto/login-user.dto';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { SupabaseAuthGuard } from '../../common/auth/supabase-auth.guard';
import { ApiResponse } from '../../common/dto/api-response.dto';

@ApiTags('users')
@Controller('users')
export class UsersController {
    constructor(private readonly usersService: UsersService) { }

    @Post('login')
    @ApiOperation({ summary: 'Login to get JWT token' })
    async login(@Body() loginUserDto: LoginUserDto): Promise<ApiResponse<any>> {
        return this.usersService.login(loginUserDto.email, loginUserDto.password);
    }

    @Post()
    @ApiOperation({ summary: 'Create a new user (Supabase Auth)' })
    async create(@Body() createUserDto: CreateUserDto): Promise<ApiResponse<UserResponseDto>> {
        return this.usersService.create(createUserDto);
    }

    @Get()
    @ApiBearerAuth()
    @UseGuards(SupabaseAuthGuard)
    @ApiOperation({ summary: 'List all users (Admin)' })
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
}
