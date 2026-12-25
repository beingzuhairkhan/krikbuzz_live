import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User, UserDocument } from '../database/schemas';
import { JwtPayload } from '../auth/jwt-payload.interface';

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<UserDocument>,
  ) {}

  async me(user: JwtPayload): Promise<unknown> {
    const u = await this.users
      .findById(user.sub)
      .select('-passwordHash')
      .lean()
      .exec();
    if (!u) throw new NotFoundException('User not found');
    return {
      id: String(u._id),
      name: u.name,
      email: u.email,
      role: u.role,
      points: u.points,
    };
  }
}
