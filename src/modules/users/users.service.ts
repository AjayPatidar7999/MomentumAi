import { Injectable } from '@nestjs/common';
import { UsersRepository } from './users.repository';
import { CreateUserDto } from './dto/create-user.dto';
import { UserResponseDto } from './dto/user-response.dto';

@Injectable()
export class UsersService {
    constructor(private readonly usersRepository: UsersRepository) { }

    create(createUserDto: CreateUserDto): Promise<UserResponseDto> {
        return this.usersRepository.create(createUserDto);
    }

    findAll(): Promise<UserResponseDto[]> {
        return this.usersRepository.findAll();
    }
}
