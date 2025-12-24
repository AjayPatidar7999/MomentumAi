import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';

@Injectable()
export class EncryptionService {
    private readonly logger = new Logger(EncryptionService.name);
    private readonly algorithm = 'aes-256-ctr';
    private readonly key: string;

    constructor(private readonly configService: ConfigService) {
        const key = this.configService.get<string>('ENCRYPTION_KEY');
        this.key = key || '';

        // Warn but don't crash if missing - allows app to start for other features
        // But methods will fail.
        if (!this.key) {
            this.logger.error('CRITICAL: ENCRYPTION_KEY is missing from environment variables.');
        } else if (this.key.length !== 32) {
            this.logger.warn(`ENCRYPTION_KEY length is ${this.key.length}, expected 32 characters for AES-256.`);
        }
    }

    encrypt(text: string): string {
        if (!text) return text;
        if (!this.key) throw new Error('Encryption failed: Missing ENCRYPTION_KEY');

        try {
            const iv = crypto.randomBytes(16);
            const cipher = crypto.createCipheriv(this.algorithm, Buffer.from(this.key), iv);
            let encrypted = cipher.update(text);
            encrypted = Buffer.concat([encrypted, cipher.final()]);
            return `${iv.toString('hex')}:${encrypted.toString('hex')}`;
        } catch (error) {
            this.logger.error(`Encryption failed: ${error.message}`);
            throw new Error('Encryption failed');
        }
    }

    decrypt(text: string): string {
        if (!text) return text;
        // If it looks like plain text (no colon or spaces which tokens don't usually have), return as is
        // This supports legacy plain-text tokens seamlessly
        if (!text.includes(':')) return text;
        if (!this.key) throw new Error('Decryption failed: Missing ENCRYPTION_KEY');

        try {
            const textParts = text.split(':');
            const iv = Buffer.from(textParts.shift() || '', 'hex');
            const encryptedText = Buffer.from(textParts.join(':'), 'hex');
            const decipher = crypto.createDecipheriv(this.algorithm, Buffer.from(this.key), iv);
            let decrypted = decipher.update(encryptedText);
            decrypted = Buffer.concat([decrypted, decipher.final()]);
            return decrypted.toString();
        } catch (error) {
            this.logger.error(`Decryption failed: ${error.message}`);
            // Fallback: return original text if decryption fails (assuming it might be a weird plain token)
            // But usually validation error is better. 
            throw new Error('Decryption failed');
        }
    }
}
