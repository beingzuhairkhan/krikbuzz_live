import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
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
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    const email = normalizeEmail(this.config.get<string>('ADMIN_BOOTSTRAP_EMAIL') ?? '');
    const password = this.config.get<string>('ADMIN_BOOTSTRAP_PASSWORD') ?? '';
    const name = this.config.get<string>('ADMIN_BOOTSTRAP_NAME')?.trim() ?? '';
    if (!email || !password || !name) {
      this.logger.log('Admin bootstrap skipped: admin bootstrap settings are incomplete');
      return;
    }

    try {
      const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
      await this.userModel.findOneAndUpdate(
        { email },
        { $set: { name, email, passwordHash, role: 'admin' }, $setOnInsert: { points: 0 } },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      ).exec();
      this.logger.log('Admin bootstrap account is ready');
    } catch (error) {
      this.logger.error('Admin bootstrap failed', error instanceof Error ? error.stack : undefined);
    }
  }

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
