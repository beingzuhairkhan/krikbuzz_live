import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import * as bcrypt from 'bcrypt';
import { User, UserDocument } from '../database/schemas';
import { SignupDto, LoginDto } from './dto/auth.dto';

const BCRYPT_ROUNDS = 12;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly jwt: JwtService,
  ) {}

  private toUserResponse(u: UserDocument) {
    return {
      id: String(u._id),
      name: u.name,
      email: u.email,
      role: u.role,
    };
  }

  private signToken(u: UserDocument): Promise<string> {
    return this.jwt.signAsync({
      sub: String(u._id),
      email: u.email,
      role: u.role,
    });
  }

  async signup(dto: SignupDto): Promise<{ token: string; user: unknown }> {
    const email = normalizeEmail(dto.email);
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    try {
      const created = await this.userModel.create({
        name: dto.name.trim(),
        email,
        passwordHash,
        role: 'fan',
        points: 0,
      });
      const token = await this.signToken(created);
      return { token, user: this.toUserResponse(created) };
    } catch (err) {
      if (
        typeof err === 'object' &&
        err !== null &&
        (err as { code?: number }).code === 11000
      ) {
        throw new ConflictException('Email already registered');
      }
      throw err;
    }
  }

  async login(dto: LoginDto): Promise<{ token: string; user: unknown }> {
    const email = normalizeEmail(dto.email);
    const user = await this.userModel
      .findOne({ email })
      .select('+passwordHash')
      .exec();
    if (!user) throw new UnauthorizedException('Invalid credentials');
    const ok = await bcrypt.compare(dto.password, user.passwordHash);
    if (!ok) throw new UnauthorizedException('Invalid credentials');
    const token = await this.signToken(user);
    return { token, user: this.toUserResponse(user) };
  }
}
