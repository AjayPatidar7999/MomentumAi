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
            // 1. Get Meeting & User Preference
            const { data: meeting, error: mErr } = await this.supabase
                .from('meetings')
                .select('id, user_id, users(jira_project_key, display_name)')
                .eq('bot_id', botId)
                .single();

            if (mErr || !meeting) {
                this.logger.error(`❌ Meeting not found for bot ${botId}`);
                return;
            }

            const projectKey = (meeting as any).users?.jira_project_key;
            let hostName = (meeting as any).users?.display_name || "Ajay Patidar";

            // 2. Get Transcript Data
            let transcriptData;

            // A. Check for TEST MODE bypass (Prevents network calls during Swagger tests)
            if (transcriptId.toLowerCase().includes('test')) {
                this.logger.warn(`🧪 TEST MODE: Bypassing Network. Using sample transcript.`);
                transcriptData = [
                    { speaker: hostName, text: "We need to fix the login logic and update the Jira integration.", words: [{ start_timestamp: { relative: 0 }, end_timestamp: { relative: 10 } }] },
                    { speaker: "Team Member", text: "I will handle the documentation tasks today.", words: [{ start_timestamp: { relative: 15 }, end_timestamp: { relative: 30 } }] }
                ];
            }
            else {
                // B. Check local DB first (If transcript was already saved, we don't hit the internet)
                const { data: local } = await this.supabase.from('transcripts').select('content').eq('meeting_id', meeting.id).single();

                if (local?.content) {
                    this.logger.log(`📦 Found transcript in local DB. Skipping AWS S3 download.`);
                    transcriptData = local.content;
                } else {
                    // C. Fallback to Network (Recall API) only if not in DB
                    this.logger.log(`🌐 Calling Recall API for transcript...`);
                    transcriptData = await this.recallService.getTranscriptFromId(transcriptId);

                    // Save to DB immediately to prevent network errors for meeting
                    await this.supabase.from('transcripts').upsert({
                        meeting_id: meeting.id,
                        content: transcriptData
                    }, { onConflict: 'meeting_id' });
                }
            }

            if (!transcriptData) throw new Error('No transcript data available');

            // 3. Extract Metadata (Duration & Participants)
            let durationDisplay = "0m 0s";
            const participantNames = new Set<string>();

            if (Array.isArray(transcriptData) && transcriptData.length > 0) {
                transcriptData.forEach((seg: any) => {
                    // Support both Recall speaker formats
                    const name = seg.speaker || seg.participant?.name;
                    if (name) participantNames.add(name);
                });

                const first = transcriptData[0];
                const last = transcriptData[transcriptData.length - 1];

                const start = first.words?.[0]?.start_timestamp?.relative || first.start_time || 0;
                const endTime = last.words?.length > 0
                    ? last.words[last.words.length - 1]?.end_timestamp?.relative
                    : (last.end_time || 0);

                const totalSeconds = Math.round(Number(endTime) - Number(start));
                durationDisplay = `${Math.floor(Math.max(0, totalSeconds) / 60)}m ${Math.max(0, totalSeconds) % 60}s`;
            }

            // 4. AI Analysis
            this.logger.log(`🧠 AI is analyzing transcript...`);
            const aiResult = await this.aiService.analyzeTranscript(transcriptData);
            const jiraTickets: any[] = [];
            const actionItems = (aiResult.action_items || []) as any[];

            // DISABLE automatic Jira ticket creation for now.
            // Tickets will be created manually by the user from the UI.
            /*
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
                            meeting.user_id,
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
            }
            */

            // 5. Update Meeting Record
            await this.supabase.from('meetings').update({
                status: 'completed',
                meeting_title: aiResult.meeting_title,
                summary: aiResult.summary,
                roi_score: aiResult.roi_score,
                key_decisions: aiResult.key_decisions,
                action_items: aiResult.action_items,
                jira_tickets: jiraTickets,
                meeting_duration: durationDisplay,
                timeline: aiResult.timeline || [],
                host_name: hostName,
                participants: {
                    count: participantNames.size || 1,
                    names: Array.from(participantNames).length > 0 ? Array.from(participantNames) : [hostName]
                },
                speaker_contribution: aiResult.speaker_contribution || []
            }).eq('id', meeting.id);

            this.logger.log(`✅ Meeting Finalized: ${aiResult.meeting_title} (${durationDisplay})`);

        } catch (error) {
            this.logger.error(`💥 FATAL ERROR in saveTranscript: ${error.message}`);
        }
    }
}