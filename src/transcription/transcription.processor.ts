import { Process, Processor } from '@nestjs/bull';
import { Logger, Inject } from '@nestjs/common';
import { Job } from 'bull';
import { RecallService } from '../recall/recall.service';
import { SupabaseClient } from '@supabase/supabase-js';
import { AiService } from '../modules/ai/ai.service';

@Processor('transcription')
export class TranscriptionProcessor {
    private readonly logger = new Logger(TranscriptionProcessor.name);

    constructor(
        private readonly recallService: RecallService,
        private readonly aiService: AiService,
        @Inject('SUPABASE_ADMIN_CLIENT') private readonly supabase: SupabaseClient,
    ) { }

    // This is a placeholder for a future feature, no changes needed.
    @Process('process-transcript')
    async handleTranscription(job: Job<{ botId: string }>) {
        this.logger.log(`Received process-transcript job for bot ${job.data.botId}, but it is not yet implemented.`);
    }

    @Process('save-transcript')
    async saveTranscript(job: Job<{ botId: string; transcriptId: string }>) {
        const { botId, transcriptId } = job.data;
        this.logger.log(`Processing transcript job for bot ${botId} (Transcript ID: ${transcriptId})`);

        try {
            // 1. Fetch Raw Transcript JSON from Recall
            const transcriptData = await this.recallService.getTranscriptFromId(transcriptId);
            if (!transcriptData) {
                this.logger.error(`Failed to fetch transcript data for ID: ${transcriptId}`);
                return;
            }
            
            // 2. Find the corresponding meeting in our database
            const { data: meeting, error: meetingError } = await this.supabase
                .from('meetings')
                .select('id')
                .eq('bot_id', botId)
                .single();

            if (meetingError || !meeting) {
                this.logger.error(`Meeting not found for bot ${botId}. Aborting summary generation.`);
                return;
            }

            // 3. Save the Raw JSON to the 'transcripts' table
            // This preserves timestamps and speaker data for the frontend UI.
            // upsert will create or update the record based on the meeting_id.
            const { error: transcriptSaveError } = await this.supabase
                .from('transcripts')
                .upsert({ meeting_id: meeting.id, content: transcriptData }, { onConflict: 'meeting_id' });

            if (transcriptSaveError) {
                this.logger.error(`Failed to save raw transcript: ${transcriptSaveError.message}`);
                // We can still proceed to generate a summary even if saving fails.
            } else {
                this.logger.log(`Successfully saved raw transcript for meeting ${meeting.id}`);
            }

            // 4. Trigger AI Analysis (pass the raw JSON directly)
            // The AiService's formatTranscript helper will handle converting it to text.
            this.logger.log(`🧠 Sending transcript to AI for analysis...`);
            const aiResult = await this.aiService.analyzeTranscript(transcriptData);

            // 5. Update the 'meetings' table with the AI-generated insights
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
                this.logger.error(`Failed to update meeting with AI summary: ${updateError.message}`);
            } else {
                this.logger.log(`✅ Meeting ${meeting.id} fully processed and summarized!`);
            }

        } catch (error) {
            this.logger.error(`FATAL ERROR in saveTranscript job for bot ${botId}: ${error.message}`);
            throw error; // Rethrow to let the Bull queue handle retries/failures.
        }
    }
}