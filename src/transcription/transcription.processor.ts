import { Process, Processor } from '@nestjs/bull';
import { Job } from 'bull';
import { TranscriptionService } from './transcription.service';

@Processor('transcription')
export class TranscriptionProcessor {
    constructor(private readonly transcriptionService: TranscriptionService) {}

    @Process('save-transcript')
    async handleTranscription(job: Job<{ botId: string; transcriptId: string }>) {
        await this.transcriptionService.saveTranscript(job.data);
    }
}