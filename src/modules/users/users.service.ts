import { Injectable, Inject, Logger, HttpStatus, BadRequestException } from '@nestjs/common';
import { SupabaseClient, Provider } from '@supabase/supabase-js';
import axios from 'axios';
import { ConfigService } from '@nestjs/config'; // <--- ADDED
import { CreateUserDto } from './dto/create-user.dto';
import { UserResponseDto } from './dto/user-response.dto';
import { LoginResponseDto } from './dto/login-response.dto';
import { ApiResponse } from '../../common/dto/api-response.dto';
import { MESSAGES } from '../../common/constants/messages';
import { EncryptionService } from '../../common/security/encryption.service';

@Injectable()
export class UsersService {
    private readonly logger = new Logger(UsersService.name);

    constructor(
        @Inject('SUPABASE_ADMIN_CLIENT') private readonly supabase: SupabaseClient,
        private readonly configService: ConfigService,
        private readonly encryptionService: EncryptionService,
    ) { }

    private async refreshGoogleToken(userId: string, refreshToken: string) {
        this.logger.log(`Attempting to refresh token for user ${userId}...`);

        const clientId = this.configService.get<string>('ClientID');
        const clientSecret = this.configService.get<string>('Clientsecret');
        const tokenUrl = 'https://oauth2.googleapis.com/token';

        try {
            const response = await axios.post(tokenUrl, {
                client_id: clientId,
                client_secret: clientSecret,
                refresh_token: refreshToken,
                grant_type: 'refresh_token',
            });

            const newAccessToken = response.data.access_token;

            // Encrypt the new Access Token before saving
            const encryptedAccessToken = this.encryptionService.encrypt(newAccessToken);

            const { error: dbError } = await this.supabase
                .from('users')
                .update({ google_access_token: encryptedAccessToken })
                .eq('id', userId);

            if (dbError) {
                throw new Error(`DB Update Failed: ${dbError.message}`);
            }

            this.logger.log(`✅ Token successfully refreshed and saved for user ${userId}`);
            return newAccessToken;

        } catch (error) {
            this.logger.error(`❌ Failed to refresh token for user ${userId}. Clearing tokens.`);
            // Clear the tokens in DB so scheduler stops trying and user has to re-login
            await this.supabase.from('users').update({ google_access_token: null, google_refresh_token: null }).eq('id', userId);
            throw new Error('Google Token Refresh Failed. User must re-login.');
        }
    }

    // 1. Create User (Email/Password)
    async create(createUserDto: CreateUserDto): Promise<ApiResponse<UserResponseDto>> {
        const { email, password, name } = createUserDto;

        const { data: authData, error: authError } = await this.supabase.auth.admin.createUser({
            email,
            password,
            email_confirm: true,
            user_metadata: { name },
        });

        if (authError) {
            this.logger.error(`Failed to create user in Auth: ${authError.message}`);
            throw new Error(authError.message);
        }

        const { data: profileData, error: profileError } = await this.supabase
            .from('users')
            .insert({
                id: authData.user.id,
                email,
                display_name: name,
            })
            .select()
            .single();

        if (profileError) {
            this.logger.warn(`Profile creation might have been handled by trigger: ${profileError.message}`);
        }

        return new ApiResponse(HttpStatus.CREATED, MESSAGES.USER_CREATED, profileData as UserResponseDto);
    }

    async login(email: string, password: string): Promise<ApiResponse<LoginResponseDto>> {
        const { data, error } = await this.supabase.auth.signInWithPassword({ email, password });

        if (error) throw new BadRequestException(error.message);
        if (!data.user || !data.session) throw new BadRequestException('Login failed: Invalid response from Auth provider');

        const result: LoginResponseDto = {
            id: data.user.id,
            email: data.user.email,
            email_confirmed_at: data.user.email_confirmed_at,
            phone: data.user.phone,
            last_sign_in_at: data.user.last_sign_in_at,
            name: data.user.user_metadata?.name || '',
            access_token: data.session.access_token,
            refresh_token: data.session.refresh_token,
        };

        return new ApiResponse(HttpStatus.OK, MESSAGES.USER_LOGGED_IN, result);
    }

    // 5. Generate OAuth URL (Google/GitHub)
    async getOAuthLoginUrl(provider: Provider, redirectTo?: string): Promise<ApiResponse<{ url: string }>> {
        const options: any = { redirectTo: redirectTo, skipBrowserRedirect: true, };
        if (provider === 'google') {
            options.scopes = 'https://www.googleapis.com/auth/calendar.readonly';
            options.queryParams = { access_type: 'offline', prompt: 'consent' };
        }
        const { data, error } = await this.supabase.auth.signInWithOAuth({ provider: provider, options: options });
        if (error) throw new Error(error.message);
        return new ApiResponse(HttpStatus.OK, `Login URL for ${provider} generated`, { url: data.url });
    }

    // 6. Save Google Calendar Token
    async saveGoogleToken(userId: string, accessToken: string, refreshToken?: string) {
        const updateData: any = {
            google_access_token: this.encryptionService.encrypt(accessToken)
        };
        if (refreshToken) {
            updateData.google_refresh_token = this.encryptionService.encrypt(refreshToken);
        }

        const { error } = await this.supabase.from('users').update(updateData).eq('id', userId);
        if (error) throw new Error(error.message);
        return new ApiResponse(HttpStatus.OK, 'Google token saved successfully (Encrypted)', null);
    }

    // 7. Fetch Google Calendar Events (Updated to use Refresh & Encryption & Link Extraction)
    async fetchCalendarEvents(userId: string, attemptCount: number = 0) {
        // A. Get Tokens from DB
        const { data: user } = await this.supabase
            .from('users')
            .select('google_access_token, google_refresh_token')
            .eq('id', userId)
            .single();

        if (!user?.google_access_token) {
            throw new Error('Google Calendar not connected. Sync Google Calendar first.');
        }

        let currentToken: string;
        try {
            currentToken = this.encryptionService.decrypt(user.google_access_token);
        } catch (e) {
            this.logger.error(`Token decryption failed for user ${userId}: ${e.message}`);
            throw new Error('Google Token Invalid. Please login again.');
        }

        try {
            // B. Try to call Google API - Only fetch events for next 24 hours
            const now = new Date();
            const next24Hours = new Date(now.getTime() + 24 * 60 * 60 * 1000);

            const response = await axios.get('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
                headers: { Authorization: `Bearer ${currentToken}` },
                params: {
                    timeMin: now.toISOString(),
                    timeMax: next24Hours.toISOString(),  // Limit to next 24 hours
                    maxResults: 50,  // Increased since we're limiting time window
                    singleEvents: true,
                    orderBy: 'startTime',
                },
            });

            // C. Success - Extract Links Logic
            const meetEvents = response.data.items
                .map((e: any) => {
                    // Robust Link Extraction: Check hangoutLink, location, and description
                    const meetLink = e.hangoutLink || this.extractMeetingLink(e.location) || this.extractMeetingLink(e.description);

                    if (!meetLink) return null; // Skip if no link found

                    return {
                        id: e.id,
                        summary: e.summary,
                        startTime: e.start.dateTime,
                        endTime: e.end.dateTime,
                        meetLink: meetLink,
                        status: 'upcoming'
                    };
                })
                .filter((e: any) => e !== null);

            return new ApiResponse(HttpStatus.OK, 'Google Meet events fetched successfully', meetEvents);

        } catch (error) {
            // D. Handle 401 (Expired Token) and attempt silent refresh
            if (axios.isAxiosError(error) && error.response?.status === 401 && attemptCount === 0 && user.google_refresh_token) {
                this.logger.warn(`Token expired for user ${userId}. Attempting silent refresh...`);

                try {
                    const decryptedRefreshToken = this.encryptionService.decrypt(user.google_refresh_token);
                    // 1. Refresh the token
                    await this.refreshGoogleToken(userId, decryptedRefreshToken);

                    // 2. Retry the function with the new token
                    return this.fetchCalendarEvents(userId, 1); // Retry once with the new token
                } catch (refreshErr) {
                    this.logger.error(`Silent refresh failed: ${refreshErr.message}`);
                    throw new Error('Google Token Refresh Failed. Please login again.');
                }
            }

            // E. Final failure
            this.logger.error(`Failed to fetch calendar: ${error.message}`);
            throw new Error('Google Token Expired. Please login with Google again.');
        }
    }

    // Helper to extract meeting links (Zoom, Teams, Meet, etc.)
    private extractMeetingLink(text: string): string | null {
        if (!text) return null;
        // Regex to find common meeting URLs
        // Looks for zoom.us, teams.microsoft.com, meet.google.com, webex.com
        const urlRegex = /(https?:\/\/(?:[a-z0-9-]+\.)?(?:zoom\.us|teams\.microsoft\.com|meet\.google\.com|webex\.com)\/[^\s]+)/gi;
        const match = text.match(urlRegex);
        return match ? match[0] : null;
    }

    async syncCalendarEvents(userId: string) {
        try {
            // Fetch fresh events from Google
            const response = await this.fetchCalendarEvents(userId);
            if (!response || !response.data) return;
            const events = response.data;
            const nowIso = new Date().toISOString();
            const next24HoursIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

            if (events.length > 0) {
                const googleEventIds = events.map((e: any) => e.id).filter(Boolean);

                // Step 1: Fetch existing events for this user to determine which are already locked
                const { data: existingEvents } = await this.supabase
                    .from('calendar_events')
                    .select('google_event_id, bot_launched_at')
                    .eq('user_id', userId)
                    .in('google_event_id', googleEventIds);

                // Build a set of locked event IDs (bot already launched — DO NOT touch these)
                const lockedEventIds = new Set(
                    (existingEvents || [])
                        .filter((e: any) => e.bot_launched_at !== null)
                        .map((e: any) => e.google_event_id),
                );

                // Step 2: Insert only NEW events that don't exist yet (ignoreDuplicates skips conflicts)
                const newEvents = events
                    .filter((e: any) => !lockedEventIds.has(e.id))
                    .map((e: any) => ({
                        user_id: userId,
                        google_event_id: e.id,
                        summary: e.summary,
                        start_time: e.startTime,
                        end_time: e.endTime,
                        meet_link: e.meetLink,
                        status: e.status,
                    }));

                if (newEvents.length > 0) {
                    const { error } = await this.supabase
                        .from('calendar_events')
                        .upsert(newEvents, {
                            onConflict: 'user_id,google_event_id',
                            ignoreDuplicates: false,
                        });

                    if (error) {
                        this.logger.error(`Failed to sync calendar_events for user ${userId}: ${error.message}`);
                        return;
                    }
                }

                // Step 3: Update metadata only for locked events (preserve bot_launched_at)
                for (const e of events.filter((ev: any) => lockedEventIds.has(ev.id))) {
                    await this.supabase
                        .from('calendar_events')
                        .update({
                            summary: e.summary,
                            start_time: e.startTime,
                            end_time: e.endTime,
                            meet_link: e.meetLink,
                        })
                        .eq('user_id', userId)
                        .eq('google_event_id', e.id);
                }

                this.logger.log(`✅ Synced ${events.length} events (${lockedEventIds.size} locked, ${newEvents.length} new/updated) for user ${userId}`);
            } else {
                this.logger.log(`No upcoming events to sync for user ${userId}. Clearing local cache window.`);
            }

            // Cleanup stale events that are no longer in Google (only unlocked ones)
            const syncedIds = events.map((event: any) => event.id).filter(Boolean);
            let staleEventsQuery = this.supabase
                .from('calendar_events')
                .delete()
                .eq('user_id', userId)
                .gte('start_time', nowIso)
                .lte('start_time', next24HoursIso)
                .is('bot_launched_at', null);

            if (syncedIds.length > 0) {
                staleEventsQuery = staleEventsQuery.not('google_event_id', 'in', `(${syncedIds.map((id: string) => `"${id}"`).join(',')})`);
            }

            const { error: cleanupError } = await staleEventsQuery;
            if (cleanupError) {
                this.logger.warn(`Failed to cleanup stale calendar events for user ${userId}: ${cleanupError.message}`);
            }

        } catch (error) {
            this.logger.warn(`Calendar sync failed for user ${userId}: ${error.message}`);
        }
    }

    // 2. Find All Users
    async findAll(): Promise<ApiResponse<UserResponseDto[]>> {
        const { data, error } = await this.supabase.from('users').select('*');
        if (error) throw new Error(error.message);
        return new ApiResponse(HttpStatus.OK, MESSAGES.USERS_FOUND, data as UserResponseDto[]);
    }

    // 3. Find One User
    async findOne(id: string): Promise<ApiResponse<UserResponseDto>> {
        const { data, error } = await this.supabase.from('users').select('*').eq('id', id).single();
        if (error) throw new Error(error.message);
        return new ApiResponse(HttpStatus.OK, MESSAGES.USER_FOUND, data as UserResponseDto);
    }

    // --- ADD THIS METHOD TO THE CLASS ---
    async updateJiraProject(userId: string, projectKey: string) {
        const { data, error } = await this.supabase
            .from('users')
            .update({ jira_project_key: projectKey })
            .eq('id', userId)
            .select()
            .single();

        if (error) {
            this.logger.error(`❌ Failed to update Jira project key: ${error.message}`);
            throw new Error(`Database update failed: ${error.message}`);
        }

        this.logger.log(`🎯 User ${userId} updated preferred Jira project to: ${projectKey}`);
        return data;
    }
}
