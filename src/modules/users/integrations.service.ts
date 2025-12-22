import { Injectable, Inject, Logger, BadRequestException, NotFoundException } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { JiraIntegrationDto } from './dto/jira-integration.dto';

@Injectable()
export class IntegrationsService {
    private readonly logger = new Logger(IntegrationsService.name);

    constructor(
        @Inject('SUPABASE_ADMIN_CLIENT') private readonly supabase: SupabaseClient,
    ) { }

    async setJiraCredentials(userId: string, dto: JiraIntegrationDto) {
        // Prepare data for upsert
        const integrationData = {
            user_id: userId,
            provider: 'jira',
            credentials: {
                domain: dto.domain,
                email: dto.email,
                api_token: dto.apiToken
            },
            updated_at: new Date().toISOString()
        };

        const { data, error } = await this.supabase
            .from('integrations')
            .upsert(integrationData, { onConflict: 'user_id,provider' })
            .select()
            .single();

        if (error) {
            this.logger.error(`Failed to save Jira credentials for user ${userId}: ${error.message}`);
            throw new BadRequestException(`Failed to save integration: ${error.message}`);
        }

        this.logger.log(`✅ Jira integration saved for user ${userId}`);
        return { message: 'Jira integration saved successfully', data };
    }

    async getJiraCredentials(userId: string) {
        const { data, error } = await this.supabase
            .from('integrations')
            .select('credentials')
            .eq('user_id', userId)
            .eq('provider', 'jira')
            .single();

        if (error || !data) {
            // It's okay if not found, let the caller handle it or return null
            return null;
        }

        return data.credentials;
    }
}
