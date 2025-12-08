import {
    Injectable,
    NestInterceptor,
    ExecutionContext,
    CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { ApiResponse } from '../dto/api-response.dto';

@Injectable()
export class ResponseInterceptor<T> implements NestInterceptor<T, ApiResponse<T>> {
    intercept(context: ExecutionContext, next: CallHandler): Observable<ApiResponse<T>> {
        return next.handle().pipe(
            map((data) => {
                const ctx = context.switchToHttp();
                const response = ctx.getResponse();
                const statusCode = response.statusCode;

                if (data instanceof ApiResponse) {
                    return data;
                }

                // Check if data has meta property (for pagination)
                let meta;
                let responseData = data;

                if (data && typeof data === 'object' && 'meta' in data && 'data' in data) {
                    meta = data.meta;
                    responseData = data.data;
                }

                return new ApiResponse(
                    statusCode,
                    'Success',
                    responseData,
                    meta,
                );
            }),
        );
    }
}
