import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import { PROMPTS } from './prompts';

export interface MeetingAnalysis {
    summary: string;
    key_decisions: string[];
    action_items: string[];
    roi_score: number;
}

@Injectable()
export class AiService {
    private readonly logger = new Logger(AiService.name);
    private openai: OpenAI;

    constructor(private readonly configService: ConfigService) {
        const apiKey = this.configService.get<string>('OPENAI_API_KEY');
        if (apiKey) {
            this.logger.log(`✅ OpenAI Service initialized.`);
        } else {
            this.logger.warn('⚠️ OpenAI API Key is missing. Summary and Chat features may fail.');
        }

        this.openai = new OpenAI({
            apiKey: apiKey || 'dummy-key-to-prevent-crash',
        });
    }

    // --- 1. CORE ANALYSIS (with OpenAI) ---
    async analyzeTranscript(transcript: string | any): Promise<MeetingAnalysis> {
        this.logger.log('Starting AI analysis...');
        const text = this.formatTranscript(transcript);
        if (!text || text.length < 50) return this.getEmptyAnalysis();

        try {
            const completion = await this.openai.chat.completions.create({
                messages: [
                    { role: 'system', content: PROMPTS.ANALYSIS },
                    { role: 'user', content: `Analyze this transcript:\n\n${text.substring(0, 30000)}` }
                ],
                model: 'gpt-4o-mini',
                response_format: { type: 'json_object' },
            });
            const content = completion.choices[0].message.content;
            if (!content) throw new Error('Empty response from OpenAI');
            return JSON.parse(content) as MeetingAnalysis;
        } catch (error) {
            this.logger.error(`AI Analysis failed: ${error.message}`);
            return this.getEmptyAnalysis();
        }
    }

    // --- 3. CHAT BOT (with OpenAI) ---
    async chatWithMeeting(transcript: string | any, question: string) {
        if (!transcript) return "No transcript available.";
        const text = this.formatTranscript(transcript);
        try {
            const completion = await this.openai.chat.completions.create({
                messages: [
                    { role: 'system', content: PROMPTS.CHAT(text) },
                    { role: 'user', content: question }
                ],
                model: 'gpt-4o-mini',
            });
            return completion.choices[0].message.content || "No answer generated.";
        } catch (error) {
            this.logger.error(`Chat failed: ${error.message}`);
            return "AI service unavailable.";
        }
    }

    // --- 4. SEARCH & CHAT WITH PAST MEETINGS (with OpenAI) ---
    async searchPastMeetings(transcript: string | any, meetingSummary: string, question: string) {
        if (!transcript) return "A relevant meeting was found, but its transcript is unavailable.";
        const text = this.formatTranscript(transcript);
        try {
            const completion = await this.openai.chat.completions.create({
                messages: [
                    { role: 'system', content: PROMPTS.SEARCH(text, meetingSummary) },
                    { role: 'user', content: question }
                ],
                model: 'gpt-4o-mini',
            });
            return completion.choices[0].message.content || "I couldn't generate an answer.";
        } catch (error) {
            this.logger.error(`Search Chat failed: ${error.message}`);
            return "The AI service is currently unavailable.";
        }
    }

    // --- HELPER FUNCTIONS ---
    private formatTranscript(transcript: any): string {
        if (typeof transcript === 'string') return transcript;
        if (Array.isArray(transcript)) {
            return transcript.map((t: any) => `[${t.speaker || "Speaker"}]: ${t.words?.map((w: any) => w.text).join(' ') || t.text}`).join('\n');
        }
        return JSON.stringify(transcript);
    }

    private getEmptyAnalysis(): MeetingAnalysis {
        return {
            summary: 'Analysis failed or transcript too short.',
            key_decisions: [],
            action_items: [],
            roi_score: 0
        };
    }
}