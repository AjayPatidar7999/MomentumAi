import { Injectable, Logger, Inject } from '@nestjs/common';
import { RecallService } from '../recall/recall.service';
import { SupabaseClient } from '@supabase/supabase-js';
import { AiService } from '../modules/ai/ai.service';
import { JiraService } from '../modules/jira/jira.service';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class TranscriptionService {
    private readonly logger = new Logger(TranscriptionService.name);

    constructor(
        private readonly recallService: RecallService,
        private readonly aiService: AiService,
        private readonly jiraService: JiraService,
        private readonly configService: ConfigService,
        @Inject('SUPABASE_ADMIN_CLIENT') private readonly supabase: SupabaseClient,
    ) { }

    async saveTranscript(data: { botId: string; transcriptId: string }) {
        const { botId, transcriptId } = data;
        this.logger.log(`🚀 STARTING Production Automation for Bot: ${botId}`);

        try {
            // 1. Get Meeting & User Settings (To check forJira preference)
            const { data: meeting, error: mErr } = await this.supabase
                .from('meetings')
                .select('id, user_id, users(jira_project_key)')
                .eq('bot_id', botId)
                .single();

            if (mErr || !meeting) {
                this.logger.error(`❌ Meeting not found for bot ${botId}`);
                return;
            }

            // Target the manually selected project from user settings
            const projectKey = (meeting as any).users?.jira_project_key;

            // 2. Get Transcript Data (Check DB first)
            let transcriptData;
            const { data: local } = await this.supabase.from('transcripts').select('content').eq('meeting_id', meeting.id).single();
            transcriptData = local?.content || await this.recallService.getTranscriptFromId(transcriptId);

            // --- CALCULATE MEETING DURATION ---
            let durationDisplay = "0m 0s";
            if (Array.isArray(transcriptData) && transcriptData.length > 0) {
                const first = transcriptData[0];
                const last = transcriptData[transcriptData.length - 1];
                
                const start = first.words?.[0]?.start_timestamp?.relative || first.start_time || 0;
                const endTime = last.words?.length > 0 
                    ? last.words[last.words.length - 1]?.end_timestamp?.relative 
                    : (last.end_time || 0);

                const totalSeconds = Math.round(Number(endTime) - Number(start));
                const mins = Math.floor(Math.max(0, totalSeconds) / 60);
                const secs = Math.max(0, totalSeconds) % 60;
                durationDisplay = `${mins}m ${secs}s`;
            }

            // 3. AI Analysis
            this.logger.log(`🧠 AI is analyzing transcript...`);
            const aiResult = await this.aiService.analyzeTranscript(transcriptData);
            
            const jiraTickets: any[] = [];
            const actionItems = (aiResult.action_items || []) as any[];

            //Only create tickets IF projectKey exists
            if (projectKey && actionItems.length > 0) {
                this.logger.log(`🔨 Strict project [${projectKey}] found. Creating tickets...`);
                
                for (const item of actionItems) {
                    try {
                        const isObject = typeof item === 'object' && item !== null;
                        const taskDescription = isObject ? item.task : item;
                        
                        const summary = isObject && item.jira_summary ? item.jira_summary : `[Momentum] ${taskDescription}`;
                        const description = isObject && item.jira_description ? item.jira_description : taskDescription;
                        const owner = isObject ? item.owner : 'Unassigned';

                        if (!taskDescription) continue;

                        const ticket = await this.jiraService.createIssue(
                            projectKey, 
                            String(summary).substring(0, 80), 
                            `Owner: ${owner}\n\n${description}\n\nAutomated by Momentum.ai`
                        );
                        
                        if (ticket) {
                            jiraTickets.push({ key: ticket.key, url: ticket.url });
                            this.logger.log(`✅ Ticket ${ticket.key} created in project [${projectKey}]`);
                        }
                    } catch (e) {
                        this.logger.error(`❌ Jira failure in project ${projectKey}: ${e.message}`);
                    }
                }
            } else {
                this.logger.warn(`⚠️ Jira tickets skipped: ${!projectKey ? 'No project selected in settings.' : 'No tasks found.'}`);
            }

            // 5. Update Meeting Record
            await this.supabase.from('meetings').update({ 
                status: 'completed',
                summary: aiResult.summary,
                roi_score: aiResult.roi_score,
                key_decisions: aiResult.key_decisions,
                action_items: aiResult.action_items,
                jira_tickets: jiraTickets,
                meeting_duration: durationDisplay,
                timeline: aiResult.timeline || []
            }).eq('id', meeting.id);

            this.logger.log(`✅ SUCCESS! Finalized meeting ${meeting.id}. Duration: ${durationDisplay}`);

        } catch (error) {
            this.logger.error(`💥 FATAL ERROR in saveTranscript: ${error.message}`);
        }
    }
}