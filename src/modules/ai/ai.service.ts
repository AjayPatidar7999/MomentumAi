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
            this.logger.log(`✅ OpenAI Service initialized. Key found: ${apiKey.substring(0, 8)}...`);
        } else {
            this.logger.error('❌ CRITICAL: OPENAI_API_KEY is undefined. Check .env file location!');
        }

        this.openai = new OpenAI({
            apiKey: apiKey || 'dummy-key',
        });
    }

    // --- 1. CORE ANALYSIS ---
    async analyzeTranscript(transcript: string | any): Promise<MeetingAnalysis> {
        this.logger.log('Starting AI analysis...');

        const text = this.formatTranscript(transcript);

        if (!text || text.length < 50) {
            return this.getEmptyAnalysis();
        }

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
            if (!content) throw new Error('Empty response');

            return JSON.parse(content) as MeetingAnalysis;

        } catch (error) {
            this.logger.error(`AI Analysis failed: ${error.message}`);
            return this.getEmptyAnalysis();
        }
    }

    // --- 2. CHAT BOT (Fixed: Handles JSON & String) ---
    async chatWithMeeting(transcript: string | any, question: string) {
        if (!transcript) return "No transcript available.";
        
        // 👇 CRITICAL FIX: Convert JSON to String BEFORE sending to Prompt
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

    // --- 3. JIRA DRAFTER (Prepared for later today) ---
    async draftJiraTicket(transcript: string | any, taskContext: string) {
        const text = this.formatTranscript(transcript);

        // We use a temporary prompt here directly to avoid breaking if prompts.ts isn't updated yet
        const draftPrompt = `
            You are a Technical Project Manager. 
            Draft a Jira Ticket based on: "${taskContext}".
            Use this meeting context: "${text.substring(0, 10000)}".
            Output JSON: { "summary": "Title", "description": "Markdown text" }
        `;

        try {
            const completion = await this.openai.chat.completions.create({
                messages: [{ role: 'system', content: draftPrompt }],
                model: 'gpt-4o-mini',
                response_format: { type: 'json_object' },
            });
            
            const content = completion.choices[0].message.content;
            return content ? JSON.parse(content) : { summary: "Error", description: taskContext };
        } catch (error) {
            this.logger.error(`Jira drafting failed: ${error.message}`);
            return { summary: "Error generating draft", description: taskContext };
        }
    }

    // --- HELPER: Format JSON to String ---
    private formatTranscript(transcript: any): string {
        // 1. If it's already a string, return it
        if (typeof transcript === 'string') return transcript;
        
        // 2. If it's an Array (Recall JSON), format nicely
        if (Array.isArray(transcript)) {
            return transcript.map((t: any) => {
                const speaker = t.speaker || "Speaker";
                const text = t.words?.map((w: any) => w.text).join(' ') || t.text;
                return `[${speaker}]: ${text}`;
            }).join('\n');
        }
        
        // 3. Fallback: stringify whatever object it is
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