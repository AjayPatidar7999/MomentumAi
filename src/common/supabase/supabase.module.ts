import { Module, Global } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';

@Global()
@Module({
    imports: [ConfigModule],
    providers: [
        {
            provide: 'SUPABASE_CLIENT',
            useFactory: (configService: ConfigService) => {
                return createClient(
                    configService.get<string>('SUPABASE_URL') || '',
                    configService.get<string>('SUPABASE_KEY') || '',
                );
            },
            inject: [ConfigService],
        },
        {
            provide: 'SUPABASE_ADMIN_CLIENT',
            useFactory: (configService: ConfigService) => {
                const serviceRoleKey = configService.get<string>('SUPABASE_SERVICE_ROLE_KEY');
                if (!serviceRoleKey) {
                    throw new Error('SUPABASE_SERVICE_ROLE_KEY is not defined in environment variables');
                }

                return createClient(
                    configService.get<string>('SUPABASE_URL') || '',
                    serviceRoleKey,
                    {
                        auth: {
                            autoRefreshToken: false,
                            persistSession: false,
                        },
                    },
                );
            },
            inject: [ConfigService],
        },
    ],
    exports: ['SUPABASE_CLIENT', 'SUPABASE_ADMIN_CLIENT'],
})
export class SupabaseModule { }
