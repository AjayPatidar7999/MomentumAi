import { Process, Processor } from '@nestjs/bull';
import { Logger, Inject } from '@nestjs/common';
import { Job } from 'bull';
import { RecallService } from '../recall/recall.service';
import { SupabaseClient } from '@supabase/supabase-js';

@Processor('transcription')
export class TranscriptionProcessor {
    private readonly logger = new Logger(TranscriptionProcessor.name);

    constructor(
        private readonly recallService: RecallService,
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
        this.logger.log(`Saving transcript for bot ${botId} (Transcript ID: ${transcriptId})`);

        try {
            const transcript = await this.recallService.getTranscriptFromId(transcriptId);

            const { data: meeting, error: meetingError } = await this.supabase
                .from('meetings')
                .select('id')
                .eq('bot_id', botId)
                .single();

            if (meetingError || !meeting) {
                this.logger.error(`Meeting not found for bot ${botId}`);
                return;
            }

            const { data: existingTranscripts, error: fetchError } = await this.supabase
                .from('transcripts')
                .select('id')
                .eq('meeting_id', meeting.id)
                .limit(1);

            if (fetchError) {
                this.logger.error(`Failed to check existing transcript: ${fetchError.message}`);
                throw fetchError;
            }

            const existingTranscript = existingTranscripts?.[0];
            let transcriptError;

            if (existingTranscript) {
                // Update existing
                this.logger.log(`Updating existing transcript for meeting ${meeting.id}`);
                const { error } = await this.supabase
                    .from('transcripts')
                    .update({ content: transcript })
                    .eq('id', existingTranscript.id);
                transcriptError = error;
            } else {
                // Insert new
                this.logger.log(`Inserting new transcript for meeting ${meeting.id}`);
                const { error } = await this.supabase
                    .from('transcripts')
                    .insert({
                        meeting_id: meeting.id,
                        content: transcript,
                    });
                transcriptError = error;
            }

            if (transcriptError) {
                this.logger.error(`Failed to save transcript: ${transcriptError.message}`);
                throw transcriptError;
            }

            // 4. Update meeting status
            await this.supabase
                .from('meetings')
                .update({ status: 'completed' })
                .eq('id', meeting.id);

            this.logger.log(`Transcript saved successfully for bot ${botId}`);
        } catch (error) {
            this.logger.error(`Failed to save transcript: ${error.message}`);
            throw error;
        }
    }
}
