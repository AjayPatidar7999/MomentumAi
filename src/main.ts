import { NestFactory } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { ValidationPipe, Logger } from '@nestjs/common'; // <--- Added Logger here
import { AppModule } from './app.module';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';

async function bootstrap() {
  
  // 👇 TRUTH LOG: Checks which database is being loaded
  const logger = new Logger('Bootstrap');
  console.log('\n\n');
  logger.warn(`------------------------------------------------`);
  logger.warn(`🔌 CURRENT SUPABASE URL: ${process.env.SUPABASE_URL}`);
  logger.warn(`------------------------------------------------`);
  console.log('\n\n');
  // 👆 END LOGS

  const app = await NestFactory.create(AppModule);

  app.useGlobalPipes(new ValidationPipe({ transform: true }));
  app.useGlobalInterceptors(new ResponseInterceptor());
  app.useGlobalFilters(new HttpExceptionFilter());

  const config = new DocumentBuilder()
    .setTitle('Momentum API')
    .setDescription('The Momentum API description')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api', app, document);

  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();