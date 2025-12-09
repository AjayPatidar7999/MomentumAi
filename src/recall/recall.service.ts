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
                    // video: { enabled: true },
                    // audio: { enabled: true }
                }
            });
            return response.data;
        } catch (error) {
            this.logger.error(`Failed to create bot: ${error.message}`, error.response?.data);
            throw error;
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
            // 1. Get download URL
            const response = await this.axiosClient.get(`/transcript/${transcriptId}/`);
            const downloadUrl = response.data.data.download_url;

            // 2. Download JSON
            const transcriptResponse = await axios.get(downloadUrl);
            return transcriptResponse.data;
        } catch (error) {
            this.logger.error(`Failed to get transcript from ID: ${error.message}`, error.response?.data);
            throw error;
        }
    }
}
