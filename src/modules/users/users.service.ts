import { Injectable, Inject, Logger, HttpStatus } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { CreateUserDto } from './dto/create-user.dto';
import { UserResponseDto } from './dto/user-response.dto';
import { ApiResponse } from '../../common/dto/api-response.dto';
import { MESSAGES } from '../../common/constants/messages';

@Injectable()
export class UsersService {
    private readonly logger = new Logger(UsersService.name);

    constructor(
        @Inject('SUPABASE_ADMIN_CLIENT') private readonly supabase: SupabaseClient,
    ) { }

    async create(createUserDto: CreateUserDto): Promise<ApiResponse<UserResponseDto>> {
        const { email, password, name } = createUserDto;

        // 1. Create user in Supabase Auth
        const { data: authData, error: authError } = await this.supabase.auth.admin.createUser({
            email,
            password,
            email_confirm: true,
            user_metadata: { name },
        });

        if (authError) {
            this.logger.error(`Failed to create user in Auth: ${authError.message}`);
            throw new Error(authError.message);
        }

        // 2. Create user profile in 'users' table
        const { data: profileData, error: profileError } = await this.supabase
            .from('users')
            .insert({
                id: authData.user.id,
                email,
                display_name: name,
            })
            .select()
            .single();

        if (profileError) {
            this.logger.error(`Failed to create user profile: ${profileError.message}`);
            // Rollback auth user creation if profile fails? (Ideally yes, but keeping it simple for now)
            throw new Error(profileError.message);
        }

        return new ApiResponse(HttpStatus.CREATED, MESSAGES.USER_CREATED, profileData as UserResponseDto);
    }

    async findAll(): Promise<ApiResponse<UserResponseDto[]>> {
        const { data, error } = await this.supabase
            .from('users')
            .select('*');

        if (error) {
            this.logger.error(`Failed to fetch users: ${error.message}`);
            throw new Error(error.message);
        }

        return new ApiResponse(HttpStatus.OK, MESSAGES.USERS_FOUND, data as UserResponseDto[]);
    }

    async findOne(id: string): Promise<ApiResponse<UserResponseDto>> {
        const { data, error } = await this.supabase
            .from('users')
            .select('*')
            .eq('id', id)
            .single();

        if (error) {
            this.logger.error(`Failed to fetch user ${id}: ${error.message}`);
            throw new Error(error.message);
        }

        return new ApiResponse(HttpStatus.OK, MESSAGES.USER_FOUND, data as UserResponseDto);
    }

    async login(email: string, password: string): Promise<ApiResponse<any>> {
        const { data, error } = await this.supabase.auth.signInWithPassword({
            email,
            password,
        });

        if (error) {
            this.logger.error(`Login failed for ${email}: ${error.message}`);
            throw new Error(error.message);
        }

        return new ApiResponse(HttpStatus.OK, MESSAGES.USER_LOGGED_IN, data);
    }
}