import { Module, Global } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { SupabaseStrategy } from './auth/supabase.strategy';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

@Global()
@Module({
    imports: [
        ConfigModule,
        PassportModule.register({ defaultStrategy: 'jwt' }),
    ],
    providers: [
        SupabaseStrategy,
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
    exports: [SupabaseStrategy, PassportModule, 'SUPABASE_CLIENT', 'SUPABASE_ADMIN_CLIENT'],
})
export class CommonModule { }
