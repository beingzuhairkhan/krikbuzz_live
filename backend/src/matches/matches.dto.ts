import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class MatchResponseDto {
  @ApiProperty() publicId!: string;
  @ApiProperty() teamA!: { name: string; short: string };
  @ApiProperty() teamB!: { name: string; short: string };
  @ApiProperty() status!: string;
  @ApiProperty() cycle!: number;
  @ApiProperty() innings!: number;
  @ApiProperty() over!: number;
  @ApiProperty() runs!: number;
  @ApiProperty() wickets!: number;
  @ApiProperty() legalBalls!: number;
  @ApiProperty() extras!: {
    wide: number;
    noball: number;
    bye: number;
    legbye: number;
  };
  @ApiProperty() runRate!: number;
  @ApiProperty() currentBatters!: { striker: string; nonStriker: string } | null;
  @ApiProperty() currentBowler!: string | null;
  @ApiProperty() lastSeq!: number;
}

export class BallsQueryDto {
  @ApiPropertyOptional({
    description: 'Return deliveries with seq > since',
    type: Number,
    minimum: 0,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  since?: number;
}

export class PredictionDto {
  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  @Max(4)
  innings!: number;

  @ApiProperty({ example: 3 })
  @IsInt()
  @Min(1)
  @Max(20)
  over!: number;

  @ApiProperty({ enum: ['0-5', '6-10', '11+'] })
  @IsString()
  @IsNotEmpty()
  bucket!: string;
}

export class ChatDto {
  @ApiProperty({ example: 'What a brilliant shot!' })
  @IsString()
  @MinLength(1)
  @MaxLength(280)
  text!: string;
}

export class AskDto {
  @ApiProperty({ example: 'Who is the top scorer?' })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  question!: string;
}

export class AnswerDto {
  @ApiProperty() answer!: string;
}
