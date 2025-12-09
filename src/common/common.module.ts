import { Module, Global } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { SupabaseStrategy } from './auth/supabase.strategy';
import { SupabaseModule } from './supabase/supabase.module';

@Global()
@Module({
    imports: [
        ConfigModule,
        PassportModule.register({ defaultStrategy: 'jwt' }),
        SupabaseModule,
    ],
    providers: [
        SupabaseStrategy,
    ],
    exports: [SupabaseStrategy, PassportModule, SupabaseModule],
})
export class CommonModule { }
