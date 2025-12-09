import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsOptional } from 'class-validator';

export class SaveProviderTokenDto {
    @ApiProperty({ description: 'The provider_token from the URL' })
    @IsString()
    @IsNotEmpty()
    accessToken: string;

    @ApiProperty({ required: false })
    @IsOptional()
    @IsString()
    refreshToken?: string;
}