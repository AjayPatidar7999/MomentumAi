import { Module, Global } from '@nestjs/common';
import { JiraService } from './jira.service';
import { JiraController } from './jira.controller';
import { ConfigModule } from '@nestjs/config';

@Global()
@Module({
    imports: [ConfigModule],
    providers: [JiraService],
    controllers: [JiraController],
    exports: [JiraService], // <--- YOU MUST HAVE THIS LINE
})
export class JiraModule {}