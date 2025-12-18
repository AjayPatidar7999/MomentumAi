export class LoginResponseDto {
    id: string;
    email?: string;
    email_confirmed_at?: string;
    phone?: string;
    last_sign_in_at?: string;
    name: string;
    access_token: string;
    refresh_token: string;
}
