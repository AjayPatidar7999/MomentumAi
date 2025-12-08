import { ApiProperty } from '@nestjs/swagger';

export class ApiResponse<T> {
    @ApiProperty()
    statusCode: number;

    @ApiProperty()
    message: string;

    data: T;

    @ApiProperty()
    timestamp: Date;

    @ApiProperty({ required: false })
    meta?: Record<string, unknown>;

    constructor(
        statusCode: number,
        message: string,
        data: T,
        meta?: Record<string, unknown>,
    ) {
        this.statusCode = statusCode;
        this.message = message;
        this.data = data;
        this.timestamp = new Date();
        this.meta = meta;
    }
}

export class ErrorResponseDto {
    @ApiProperty()
    statusCode: number;

    @ApiProperty()
    message: string;

    @ApiProperty()
    error: string;

    @ApiProperty()
    timestamp: Date;

    constructor(statusCode: number, message: string, error: string) {
        this.statusCode = statusCode;
        this.message = message;
        this.error = error;
        this.timestamp = new Date();
    }
}
