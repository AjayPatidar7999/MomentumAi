import { IsString, IsEmail, IsNotEmpty, IsUrl } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class JiraIntegrationDto {
    @ApiProperty({ example: 'https://your-domain.atlassian.net', description: 'The base URL of your Jira instance' })
    @IsUrl()
    @IsNotEmpty()
    domain: string;

    @ApiProperty({ example: 'user@example.com', description: 'The email address associated with your Jira account' })
    @IsEmail()
    @IsNotEmpty()
    email: string;

    @ApiProperty({ example: 'ATATT3xFfGF0...', description: 'Jira API Token (Create one at id.atlassian.com)' })
    @IsString()
    @IsNotEmpty()
    apiToken: string;
}
