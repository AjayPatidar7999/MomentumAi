import { Module, Global } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { SupabaseStrategy } from './auth/supabase.strategy';
import { SupabaseModule } from './supabase/supabase.module';
import { EncryptionService } from './security/encryption.service';

@Global()
@Module({
    imports: [
        ConfigModule,
        PassportModule.register({ defaultStrategy: 'jwt' }),
        SupabaseModule,
    ],
    providers: [
        SupabaseStrategy,
        EncryptionService,
    ],
    exports: [SupabaseStrategy, PassportModule, SupabaseModule, EncryptionService],
})
export class CommonModule { }
