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

    @Process('save-transcript')
    async saveTranscript(job: Job<{ botId: string; transcriptId: string }>) {
        const { botId, transcriptId } = job.data;
        this.logger.log(`Processing transcript job for bot ${botId} (Transcript ID: ${transcriptId})`);

        try {
            const transcriptData = await this.recallService.getTranscriptFromId(transcriptId);
            if (!transcriptData) {
                this.logger.error(`Failed to fetch transcript data for ID: ${transcriptId}`);
                return;
            }
            
            const { data: meeting, error: meetingError } = await this.supabase.from('meetings').select('id').eq('bot_id', botId).single();
            if (meetingError || !meeting) {
                this.logger.error(`Meeting not found for bot ${botId}. Aborting summary generation.`);
                return;
            }

            const { error: transcriptSaveError } = await this.supabase
                .from('transcripts')
                .upsert({ meeting_id: meeting.id, content: transcriptData }, { onConflict: 'meeting_id' });

            if (transcriptSaveError) {
                this.logger.error(`Failed to save raw transcript: ${transcriptSaveError.message}`);
            } else {
                this.logger.log(`Successfully saved raw transcript for meeting ${meeting.id}`);
            }

            this.logger.log(`🧠 Sending transcript to AI for analysis...`);
            const aiResult = await this.aiService.analyzeTranscript(transcriptData);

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
            throw error;
        }
    }
}