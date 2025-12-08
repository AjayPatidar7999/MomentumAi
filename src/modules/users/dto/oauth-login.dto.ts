// src/modules/users/dto/oauth-login.dto.ts
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class OAuthLoginDto {
    @ApiPropertyOptional({ 
        description: 'URL where the user should be redirected after login (must be whitelisted in Supabase)',
        example: 'http://localhost:3000/api' 
    })
    @IsOptional()
    @IsString()
    redirectTo?: string;
}