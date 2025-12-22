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
            // 1. Get Meeting & User Settings
            const { data: meeting, error: mErr } = await this.supabase
                .from('meetings')
                .select('id, user_id, users(jira_project_key)')
                .eq('bot_id', botId)
                .single();

            if (mErr || !meeting) {
                this.logger.error(`❌ Meeting not found for bot ${botId}`);
                return;
            }

            const userDefaultProject = (meeting as any).users?.jira_project_key || 'SCRUM';

            // 2. Fetch all available projects from this user's Jira account for intelligent routing
            this.logger.log(`🔍 Fetching available Jira projects for routing...`);
            const availableProjects = await this.jiraService.getProjects();

            // 3. Get Transcript Data
            let transcriptData;
            const { data: local } = await this.supabase.from('transcripts').select('content').eq('meeting_id', meeting.id).single();
            transcriptData = local?.content || await this.recallService.getTranscriptFromId(transcriptId);

            // --- ⏱️ CALCULATE MEETING DURATION ---
            let durationDisplay = "0m 0s";
            if (Array.isArray(transcriptData) && transcriptData.length > 0) {
                const firstSeg = transcriptData[0];
                const lastSeg = transcriptData[transcriptData.length - 1];
                
                const start = firstSeg.words?.[0]?.start_timestamp?.relative || firstSeg.start_time || 0;
                const end = lastSeg.words?.length > 0 
                    ? lastSeg.words[lastSeg.words.length - 1]?.end_timestamp?.relative 
                    : (lastSeg.end_time || 0);

                const totalSeconds = Math.round(Number(end) - Number(start));
                const mins = Math.floor(Math.max(0, totalSeconds) / 60);
                const secs = Math.max(0, totalSeconds) % 60;
                durationDisplay = `${mins}m ${secs}s`;
            }

            // 4. AI Analysis (Now passing projects so AI can choose)
            this.logger.log(`🧠 AI is intelligently routing tasks to correct projects...`);
            const aiResult = await this.aiService.analyzeTranscript(transcriptData, availableProjects, userDefaultProject);
            
            // 5. Multi-Project Jira Ticket Loop
            const jiraTickets: any[] = [];
            const actionItems = (aiResult.action_items || []) as any[];

            if (actionItems.length > 0) {
                this.logger.log(`🔨 Creating ${actionItems.length} tickets across different projects...`);
                
                for (const item of actionItems) {
                    try {
                        const isObject = typeof item === 'object' && item !== null;
                        
                        // Decision Logic: Use AI's suggested project, or fallback to User Default
                        const targetProjectKey = isObject && item.target_project_key 
                            ? item.target_project_key 
                            : userDefaultProject;

                        const taskDescription = isObject ? item.task : item;
                        const summary = isObject && item.jira_summary ? item.jira_summary : `[Momentum] ${taskDescription}`;
                        const description = isObject && item.jira_description ? item.jira_description : taskDescription;
                        const owner = isObject ? item.owner : 'Unspecified';

                        if (!taskDescription) continue;

                        const ticket = await this.jiraService.createIssue(
                            targetProjectKey,
                            String(summary).substring(0, 80), 
                            `Owner: ${owner}\n\n${description}\n\nAutomated by Momentum.ai`
                        );
                        
                        if (ticket) {
                            jiraTickets.push({ 
                                key: ticket.key, 
                                url: ticket.url,
                                project: targetProjectKey // Track which project it went to
                            });
                            this.logger.log(`✅ Created ${ticket.key} in project [${targetProjectKey}]`);
                        }
                    } catch (e) {
                        this.logger.error(`❌ Jira failure for an item: ${e.message}`);
                    }
                }
            }

            // 6. Update Meeting Record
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

            this.logger.log(`✅ SUCCESS! Meeting finalized with ${jiraTickets.length} tickets in various projects.`);

        } catch (error) {
            this.logger.error(`💥 FATAL ERROR in saveTranscript: ${error.message}`);
        }
    }
}