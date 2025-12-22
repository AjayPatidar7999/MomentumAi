import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosInstance } from 'axios';
import { IntegrationsService } from '../users/integrations.service';

@Injectable()
export class JiraService {
    private readonly logger = new Logger(JiraService.name);

    constructor(
        private readonly configService: ConfigService,
        private readonly integrationsService: IntegrationsService
    ) { }

    private async getClient(userId: string): Promise<AxiosInstance> {
        const credentials = await this.integrationsService.getJiraCredentials(userId);

        if (!credentials) {
            this.logger.warn(`No Jira credentials found for user ${userId}`);
            throw new BadRequestException('Jira credentials not connected. Please configure them in settings.');
        }

        const { domain, email, api_token } = credentials;

        if (!domain || !email || !api_token) {
            throw new BadRequestException('Incomplete Jira credentials. Please check your settings.');
        }

        const auth = Buffer.from(`${email}:${api_token}`).toString('base64');

        return axios.create({
            baseURL: domain,
            headers: {
                'Authorization': `Basic ${auth}`,
                'Accept': 'application/json',
                'Content-Type': 'application/json',
            },
        });
    }

    async getProjects(userId: string) {
        try {
            const client = await this.getClient(userId);
            const response = await client.get('/rest/api/3/project');
            return response.data.map((p: any) => ({ key: p.key, name: p.name }));
        } catch (error) {
            this.logger.error(`Failed to fetch projects: ${error.message}`);
            if (error instanceof BadRequestException) throw error;
            throw new BadRequestException('Failed to connect to Jira. Check your credentials.');
        }
    }

    async createIssue(userId: string, projectKey: string, summary: string, description: string) {
        try {
            const client = await this.getClient(userId);
            const body = {
                fields: {
                    project: { key: projectKey },
                    summary: summary,
                    issuetype: { name: 'Task' },
                    description: {
                        type: 'doc',
                        version: 1,
                        content: [{
                            type: 'paragraph',
                            content: [{ type: 'text', text: description || 'No description provided.' }]
                        }]
                    },
                },
            };

            const response = await client.post('/rest/api/3/issue', body);

            // Fetch the domain again to construct the URL (optimized: could pass it from getClient but strict typing might get messy, this is fine)
            // Actually, client.defaults.baseURL is available
            const baseUrl = client.defaults.baseURL;

            return {
                id: response.data.id,
                key: response.data.key,
                url: `${baseUrl}/browse/${response.data.key}`
            };

        } catch (error) {
            this.logger.error(`Jira API Error: ${error.response?.data?.errorMessages || error.message}`);
            if (error instanceof BadRequestException) throw error;
            throw new BadRequestException(`Failed to create ticket: ${JSON.stringify(error.response?.data?.errorMessages || error.message)}`);
        }
    }
}