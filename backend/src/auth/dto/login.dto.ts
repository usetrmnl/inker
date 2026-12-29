import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

/** Letters, digits and . _ - @, so a name is easy to type and cannot hide anything. */
export const USERNAME_PATTERN = /^[A-Za-z0-9._@-]+$/;
export const PASSWORD_MIN_LENGTH = 8;

export class LoginDto {
  @ApiProperty({ example: 'admin' })
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  username: string;

  @ApiProperty({ example: 'a long password' })
  @IsString()
  @MinLength(1)
  @MaxLength(256) // Prevent DOS with extremely long passwords
  password: string;
}

export class SetupDto {
  @ApiProperty({ example: 'ABCD-EFGH-JKMN', description: 'Setup code from the container log, or the current ADMIN_PIN' })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  code: string;

  @ApiProperty({ example: 'admin' })
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  @Matches(USERNAME_PATTERN, { message: 'The username may contain letters, digits and . _ - @' })
  username: string;

  @ApiProperty({ example: 'a long password' })
  @IsString()
  @MinLength(PASSWORD_MIN_LENGTH, { message: `The password needs at least ${PASSWORD_MIN_LENGTH} characters` })
  @MaxLength(256)
  password: string;
}

export class ChangePasswordDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(256)
  currentPassword: string;

  @ApiProperty()
  @IsString()
  @MinLength(PASSWORD_MIN_LENGTH, { message: `The password needs at least ${PASSWORD_MIN_LENGTH} characters` })
  @MaxLength(256)
  newPassword: string;
}
