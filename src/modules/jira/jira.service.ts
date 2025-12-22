import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosInstance } from 'axios';

@Injectable()
export class JiraService {
    private readonly logger = new Logger(JiraService.name);
    private readonly client: AxiosInstance;

    constructor(private readonly configService: ConfigService) {
        const domain = this.configService.get<string>('JIRA_DOMAIN');
        const email = this.configService.get<string>('JIRA_EMAIL');
        const token = this.configService.get<string>('JIRA_API_TOKEN');

        if (!domain || !email || !token) {
            this.logger.error('⚠️ Jira credentials missing in .env');
        }

        const auth = Buffer.from(`${email}:${token}`).toString('base64');

        this.client = axios.create({
            baseURL: domain,
            headers: {
                'Authorization': `Basic ${auth}`,
                'Accept': 'application/json',
                'Content-Type': 'application/json',
            },
        });
    }

    async getProjects() {
        try {
            const response = await this.client.get('/rest/api/3/project');
            return response.data.map((p: any) => ({ key: p.key, name: p.name }));
        } catch (error) {
            this.logger.error(`Failed to fetch projects: ${error.message}`);
            return [];
        }
    }

    async createIssue(projectKey: string, summary: string, description: string) {
        try {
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

            const response = await this.client.post('/rest/api/3/issue', body);
            
            return {
                id: response.data.id,
                key: response.data.key,
                url: `${this.configService.get('JIRA_DOMAIN')}/browse/${response.data.key}`
            };

        } catch (error) {
            this.logger.error(`Jira API Error: ${error.response?.data?.errorMessages || error.message}`);
            return null;
        }
    }
}