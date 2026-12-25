import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class SignupDto {
  @ApiProperty({ example: 'fan@example.com' })
  @IsEmail({}, { message: 'A valid email is required' })
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: 'StrongPassword123!' })
  @IsString()
  @MinLength(8, { message: 'Password must be at least 8 characters' })
  @MaxLength(128)
  password!: string;

  @ApiProperty({ example: 'Cricket Fan' })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;
}

export class LoginDto {
  @ApiProperty({ example: 'fan@example.com' })
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;
}

export class AuthResponseDto {
  @ApiProperty() token!: string;
  @ApiProperty() user!: {
    id: string;
    name: string;
    email: string;
    role: string;
  };
}
