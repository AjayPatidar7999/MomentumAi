import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosInstance } from 'axios';

@Injectable()
export class RecallService {
    private readonly logger = new Logger(RecallService.name);
    private readonly axiosClient: AxiosInstance;

    constructor(private readonly configService: ConfigService) {
        this.axiosClient = axios.create({
            baseURL: this.configService.get<string>('RECALL_API_URL') || 'https://api.recall.ai/api/v1',
            headers: {
                Authorization: `Token ${this.configService.get<string>('RECALL_API_KEY')}`,
                'Content-Type': 'application/json',
            },
        });
    }

    async createBot(meetingUrl: string, botName: string = 'Momentum Bot') {
        try {
            const response = await this.axiosClient.post('/bot', {
                meeting_url: meetingUrl,
                bot_name: botName,
                recording_config: {
                    transcript: {
                        provider: {
                            recallai_streaming: {
                                mode: 'prioritize_accuracy'
                            }
                        }
                    },

                }
            });
            return response.data;
        } catch (error) {
            this.logger.error(`Failed to create bot: ${error.message}`, error.response?.data);

            // Check for various credit/billing related errors
            const errorMessage = error.response?.data?.message || error.response?.data?.detail || error.message || '';
            const errorCode = error.response?.status;

            if (errorCode === 402 || // Payment required
                errorCode === 403 || // Forbidden (could be quota)
                errorCode === 429 || // Too many requests (rate limit)
                errorMessage.toLowerCase().includes('credit') ||
                errorMessage.toLowerCase().includes('billing') ||
                errorMessage.toLowerCase().includes('quota') ||
                errorMessage.toLowerCase().includes('limit') ||
                errorMessage.toLowerCase().includes('usage') ||
                errorMessage.toLowerCase().includes('insufficient') ||
                errorMessage.toLowerCase().includes('exhausted')) {

                const creditsError = new Error(`Recall API Error: ${errorMessage || 'Credits or quota exhausted'}`);
                creditsError.name = 'CREDITS_EXHAUSTED';
                throw creditsError;
            }

            // For network/connection errors
            if (!error.response) {
                const networkError = new Error('Unable to connect to Recall service');
                networkError.name = 'NETWORK_ERROR';
                throw networkError;
            }

            // For other API errors, preserve original error but make it more descriptive
            const apiError = new Error(`Recall API Error: ${errorMessage || error.message}`);
            apiError.name = 'RECALL_API_ERROR';
            throw apiError;
        }
    }

    async getBotStatus(botId: string) {
        try {
            const response = await this.axiosClient.get(`/bot/${botId}`);
            return response.data;
        } catch (error) {
            this.logger.error(`Failed to get bot status: ${error.message}`, error.response?.data);
            throw error;
        }
    }

    async getBotDetails(botId: string) {
        try {
            const response = await this.axiosClient.get(`/bot/${botId}`);
            return response.data;
        } catch (error) {
            this.logger.error(`Failed to get bot details: ${error.message}`, error.response?.data);
            throw error;
        }
    }

    async requestTranscription(recordingId: string) {
        try {
            const response = await this.axiosClient.post(`/recording/${recordingId}/create_transcript/`, {
                provider: 'recallai_asynchronous',
            });
            return response.data;
        } catch (error) {
            this.logger.error(`Failed to request transcription: ${error.message}`, error.response?.data);
            throw error;
        }
    }

    async getTranscriptFromId(transcriptId: string) {
        try {
            // 1. Get the download URL from Recall
            const response = await this.axiosClient.get(`/transcript/${transcriptId}/`);
            const downloadUrl = response.data.data?.download_url || response.data.download_url;

            if (!downloadUrl) throw new Error('Download URL not found in Recall response');

            // 2.Download with 3 Retries
            let attempts = 0;
            const maxAttempts = 3;

            while (attempts < maxAttempts) {
                try {
                    this.logger.log(`📥 Downloading transcript (Attempt ${attempts + 1})...`);
                    const transcriptResponse = await axios.get(downloadUrl, { timeout: 10000 });
                    return transcriptResponse.data;
                } catch (err) {
                    attempts++;
                    if (attempts >= maxAttempts) throw err; // Final fail
                    this.logger.warn(`⚠️ Network glitch, retrying in 2s...`);
                    await new Promise(res => setTimeout(res, 2000));
                }
            }
        } catch (error) {
            const errorDetail = error.response?.data ? JSON.stringify(error.response.data) : error.message;
            this.logger.error(`❌ RecallService Failure: ${errorDetail}`);
            throw new Error(errorDetail);
        }
    }
}
