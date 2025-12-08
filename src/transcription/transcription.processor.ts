import { Process, Processor } from '@nestjs/bull';
import { Logger, Inject } from '@nestjs/common';
import { Job } from 'bull';
import { RecallService } from '../recall/recall.service';
import { SupabaseClient } from '@supabase/supabase-js';
import { AiService } from '../modules/ai/ai.service'; // <--- Import AI Service

@Processor('transcription')
export class TranscriptionProcessor {
    private readonly logger = new Logger(TranscriptionProcessor.name);

    constructor(
        private readonly recallService: RecallService,
        private readonly aiService: AiService, // <--- Inject AI Service
        @Inject('SUPABASE_ADMIN_CLIENT') private readonly supabase: SupabaseClient,
    ) { }

    @Process('process-transcript')
    async handleTranscription(job: Job<{ botId: string }>) {
        const { botId } = job.data;
        this.logger.log(`Requesting transcription for bot ${botId}`);

        try {
            // 1. Get bot details to find recording ID
            const bot = await this.recallService.getBotDetails(botId);
            const recordingId = bot.recordings?.[0]?.id;

            if (!recordingId) {
                this.logger.error(`No recording found for bot ${botId}`);
                return;
            }

            // 2. Request transcription
            await this.recallService.requestTranscription(recordingId);
            this.logger.log(`Transcription requested for recording ${recordingId}`);
        } catch (error) {
            this.logger.error(`Failed to request transcription: ${error.message}`);
            throw error;
        }
    }

    @Process('save-transcript')
    async saveTranscript(job: Job<{ botId: string; transcriptId: string }>) {
        const { botId, transcriptId } = job.data;
        this.logger.log(`Processing transcript for bot ${botId} (Transcript ID: ${transcriptId})`);

        try {
            // 1. Fetch Raw Transcript from Recall
            const transcriptData = await this.recallService.getTranscriptFromId(transcriptId);
            
            // Recall returns a JSON. We need to extract the text for the AI.
            // Logic to flatten the JSON into a single string:
            let fullText = "";
            if (Array.isArray(transcriptData)) {
                // If it's a list of words/segments
                fullText = transcriptData.map((t: any) => t.text || t.words?.map((w:any) => w.text).join(' ')).join(' ');
            } else if (typeof transcriptData === 'object') {
                // Fallback for different Recall structures
                fullText = JSON.stringify(transcriptData);
            }

            // 2. Find the Meeting in DB
            const { data: meeting, error: meetingError } = await this.supabase
                .from('meetings')
                .select('id')
                .eq('bot_id', botId)
                .single();

            if (meetingError || !meeting) {
                this.logger.error(`Meeting not found for bot ${botId}`);
                return;
            }

            // 3. Save Raw Transcript to 'transcripts' table
            const { data: existingTranscripts } = await this.supabase
                .from('transcripts')
                .select('id')
                .eq('meeting_id', meeting.id)
                .limit(1);

            if (existingTranscripts && existingTranscripts.length > 0) {
                await this.supabase
                    .from('transcripts')
                    .update({ content: transcriptData }) 
                    .eq('id', existingTranscripts[0].id);
            } else {
                await this.supabase
                    .from('transcripts')
                    .insert({
                        meeting_id: meeting.id,
                        content: transcriptData,
                    });
            }

            // =========================================================
            // 4. TRIGGER AI ANALYSIS (The Brain) - THIS WAS MISSING
            // =========================================================
            this.logger.log(`🧠 Sending transcript to AI for analysis...`);
            
            // Call the AI Service
            const aiResult = await this.aiService.analyzeTranscript(fullText);

            // 5. Update Meeting with AI Insights
            const { error: updateError } = await this.supabase
                .from('meetings')
                .update({ 
                    status: 'completed',
                    summary: aiResult.summary,
                    roi_score: aiResult.roi_score,
                    key_decisions: aiResult.key_decisions,
                    action_items: aiResult.action_items 
                })
                .eq('id', meeting.id);

            if (updateError) {
                this.logger.error(`Failed to update meeting stats: ${updateError.message}`);
            } else {
                this.logger.log(`✅ Meeting ${meeting.id} fully processed with AI insights!`);
            }

        } catch (error) {
            this.logger.error(`Failed to save/analyze transcript: ${error.message}`);
            throw error;
        }
    }
}