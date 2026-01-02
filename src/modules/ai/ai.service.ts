import { Injectable, Inject, Logger, BadRequestException, forwardRef } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SupabaseClient } from '@supabase/supabase-js';
import OpenAI from 'openai';
import { PROMPTS } from './prompts';
import { MeetingsService } from '../../meetings/meetings.service';

export interface MeetingAnalysis {
    meeting_title: string;
    summary: string;
    key_decisions: string[];
    action_items: any[];
    roi_score: number;
    timeline: any[];
    speaker_contribution: any[];
}

@Injectable()
export class AiService {
    private readonly logger = new Logger(AiService.name);
    private openai: OpenAI;

    constructor(
        @Inject('SUPABASE_ADMIN_CLIENT') private readonly supabase: SupabaseClient,
        private readonly configService: ConfigService,
        @Inject(forwardRef(() => MeetingsService)) 
        private readonly meetingsService: MeetingsService,
    ) {
        const apiKey = this.configService.get<string>('OPENAI_API_KEY');
        if (apiKey) { this.logger.log(`✅ OpenAI Service initialized.`); }
        else { this.logger.warn('⚠️ OpenAI API Key is missing.'); }
        this.openai = new OpenAI({ apiKey: apiKey || 'dummy-key' });
    }

   async handleStatefulChat(userId: string, question: string, sessionId?: string, context: { meetingId?: string; searchQuery?: string } = {}) {
        let history: any[] = [];
        let currentSessionId = sessionId;
        let meetingContext: any = null;

        // 1. Load Session History
        if (sessionId) {
            const { data: session } = await this.supabase.from('chat_sessions').select('history, meeting_id').eq('id', sessionId).eq('user_id', userId).single();
            if (session) {
                history = session.history || [];
                
                // --- FIX 1: Prevent "Sticky Sessions" ---
                // Only lock to the old meeting ID if we are NOT trying to perform a new search.
                // If a searchQuery exists, we ignore the old ID to allow finding new relevant meetings.
                if (session.meeting_id && !context.searchQuery) {
                    context.meetingId = session.meeting_id;
                }
            }
        }

        // 2. Fetch Context (Specific Meeting OR New Search)
        if (context.meetingId) {
            const meetingResponse = await this.meetingsService.getMeetingById(userId, context.meetingId);
            meetingContext = meetingResponse.data;
        } else if (context.searchQuery) {
            // This now runs even if a session ID exists, thanks to Fix 1
            meetingContext = await this.meetingsService.findRelevantMeeting(userId, context.searchQuery);
        }

        // 3. Professional Fallback if no data found
        if (!meetingContext) {
            return { 
                answer: "I've searched your past meetings, but I couldn't find any discussions related to that topic. Is there a specific project or person you'd like me to check?", 
                sessionId: currentSessionId 
            };
        }
        
        const rawTranscript = meetingContext.transcript.raw || meetingContext.transcript.text;
        const formattedTranscript = this.formatTranscript(rawTranscript);
        // Added safety check for analytics/summary
        const meetingSummary = meetingContext.analytics?.summary || meetingContext.summary || "No summary available";
        
        const promptTemplate = context.searchQuery ? PROMPTS.SEARCH : PROMPTS.CHAT;
        const systemPrompt = promptTemplate
            .replace('{transcript}', formattedTranscript.substring(0, 25000))
            .replace('{meetingSummary}', meetingSummary);

        const messages: any[] = [ { role: 'system', content: systemPrompt }, ...history, { role: 'user', content: question }];
        
        try {
            const completion = await this.openai.chat.completions.create({ messages, model: 'gpt-4o-mini' });
            const answer = completion.choices[0].message.content || "No answer generated.";
            const newHistory = [...history, { role: 'user', content: question }, { role: 'assistant', content: answer }];

            // 4. Save Session Logic
            if (currentSessionId) {
                await this.supabase.from('chat_sessions').update({ history: newHistory, expires_at: new Date(Date.now() + 3600 * 1000) }).eq('id', currentSessionId);
            } else {
                // --- FIX 2: Prevent Database Crash (UUID Error) ---
                // If the ID is our fake 'multi-search-result', save NULL instead.
                const meetingIdToSave = (meetingContext.id === 'multi-search-result') ? null : meetingContext.id;

                const { data: newSession, error } = await this.supabase.from('chat_sessions').insert({ 
                    user_id: userId, 
                    meeting_id: meetingIdToSave, // Safe ID
                    history: newHistory 
                }).select('id').single();

                if (error || !newSession) throw new Error(`Failed to create chat session: ${error?.message}`);
                currentSessionId = newSession.id;
            }

            return { answer, sessionId: currentSessionId };
        } catch (error) {
            this.logger.error(`Stateful Chat failed: ${error.message}`);
            return { answer: "The AI service is currently unavailable.", sessionId: currentSessionId };
        }
    }
    async analyzeTranscript(transcript: string | any): Promise<MeetingAnalysis> {
        const text = this.formatTranscript(transcript);
        if (!text || text.length < 50) return this.getEmptyAnalysis();
        try {
            const completion = await this.openai.chat.completions.create({
                messages: [ { role: 'system', content: PROMPTS.ANALYSIS }, { role: 'user', content: `Analyze this transcript:\n\n${text.substring(0, 30000)}` }],
                model: 'gpt-4o-mini', 
                response_format: { type: 'json_object' },
            });
            const content = completion.choices[0].message.content;
            return JSON.parse(content || '{}') as MeetingAnalysis;
        } catch (error) {
            this.logger.error(`AI Analysis failed: ${error.message}`);
            return this.getEmptyAnalysis();
        }
    }

    private formatTranscript(transcript: any): string {
        if (typeof transcript === 'string') return transcript;
        if (Array.isArray(transcript)) {
            return transcript.map((t: any) => `[${t.speaker || t.participant?.name || "Speaker"}]: ${t.words?.map((w: any) => w.text).join(' ') || t.text}`).join('\n');
        }
        return JSON.stringify(transcript);
    }

    private getEmptyAnalysis(): MeetingAnalysis {
        return { 
            meeting_title: 'Untitled Meeting', 
            summary: 'Analysis failed or transcript too short.', 
            key_decisions: [], 
            action_items: [], 
            roi_score: 0,
            timeline: [],
            speaker_contribution: []
        };
    }
}