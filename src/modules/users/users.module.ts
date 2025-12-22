import { Module } from '@nestjs/common';
import { UsersService } from './users.service';
import { IntegrationsService } from './integrations.service';
import { UsersController } from './users.controller';
import { CommonModule } from '../../common/common.module';

@Module({
    imports: [CommonModule],
    controllers: [UsersController],
    providers: [
        UsersService,
        IntegrationsService
    ],
    exports: [
        UsersService,
        IntegrationsService
    ]
})
export class UsersModule { }
