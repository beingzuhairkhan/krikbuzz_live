import { BadRequestException, PipeTransform } from '@nestjs/common';
import { Types } from 'mongoose';

export class MongoIdValidationPipe implements PipeTransform<string> {
  transform(value: string): string {
    // Accept well-known public match ids (e.g. "demo") and ObjectIds.
    if (value === 'demo' || /^[a-zA-Z0-9_-]{1,64}$/.test(value)) return value;
    if (Types.ObjectId.isValid(value)) return value;
    throw new BadRequestException('Invalid identifier');
  }
}
