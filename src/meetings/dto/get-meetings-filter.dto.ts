import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsInt, Min } from 'class-validator';
import { Type } from 'class-transformer';

export enum MeetingStatus {
    SCHEDULED = 'scheduled',
    COMPLETED = 'completed',
    ENDED = 'ended',
    FAILED = 'failed',
}

export class GetMeetingsFilterDto {
    @ApiPropertyOptional({ enum: MeetingStatus })
    @IsOptional()
    @IsEnum(MeetingStatus)
    status?: MeetingStatus;

    @ApiPropertyOptional({ minimum: 1, default: 1 })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    page?: number = 1;

    @ApiPropertyOptional({ minimum: 1, default: 10 })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    limit?: number = 10;
}
