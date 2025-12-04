import { Injectable } from '@nestjs/common';
import { CreateUserDto } from './dto/create-user.dto';
import { UserResponseDto } from './dto/user-response.dto';

@Injectable()
export class UsersRepository {
    private users: UserResponseDto[] = [];

    async create(createUserDto: CreateUserDto): Promise<UserResponseDto> {
        const newUser = {
            id: Date.now().toString(),
            ...createUserDto,
        };
        this.users.push(newUser);
        return newUser;
    }

    async findAll(): Promise<UserResponseDto[]> {
        return this.users;
    }
}
