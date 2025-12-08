import {
    ExceptionFilter,
    Catch,
    ArgumentsHost,
    HttpException,
    HttpStatus,
} from '@nestjs/common';
import { Response } from 'express';
import { ErrorResponseDto } from '../dto/api-response.dto';

@Catch(HttpException)
export class HttpExceptionFilter implements ExceptionFilter {
    catch(exception: HttpException, host: ArgumentsHost) {
        const ctx = host.switchToHttp();
        const response = ctx.getResponse<Response>();
        const status = exception.getStatus();
        const exceptionResponse = exception.getResponse();

        let message = 'Internal server error';
        let error = 'Internal Server Error';

        if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
            message = (exceptionResponse as any).message || message;
            error = (exceptionResponse as any).error || error;

            // Handle array of messages (e.g. class-validator)
            if (Array.isArray(message)) {
                message = message.join(', ');
            }
        } else if (typeof exceptionResponse === 'string') {
            message = exceptionResponse;
        }

        const errorResponse = new ErrorResponseDto(status, message, error);

        response.status(status).json(errorResponse);
    }
}
