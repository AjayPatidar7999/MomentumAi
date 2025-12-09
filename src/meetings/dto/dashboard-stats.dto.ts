import { ApiProperty } from '@nestjs/swagger';

export class DashboardStatsDto {
    @ApiProperty({ example: 10, description: 'Total number of meetings created' })
    totalMeetings: number;

    @ApiProperty({ example: 5, description: 'Number of completed meetings' })
    completedMeetings: number;

    @ApiProperty({ example: 2, description: 'Number of active/scheduled meetings' })
    upcomingMeetings: number;
}