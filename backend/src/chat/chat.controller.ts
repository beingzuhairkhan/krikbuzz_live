import {
  Body,
  Delete,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { Request } from 'express';
import { ChatService } from './chat.service';
import { ChatDto } from '../matches/matches.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { JwtPayload } from '../auth/jwt-payload.interface';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';

@ApiTags('chat')
@Controller('api/matches/:id/chat')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Post()
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(201)
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description: 'Returns the original accepted message for a matching retry.',
  })
  @ApiOperation({ summary: 'Post a moderated fan chat message' })
  post(@Param('id') id: string, @Req() req: Request, @Body() dto: ChatDto) {
    return this.chat.post(
      id,
      req.user as JwtPayload,
      dto.text,
      req.get('Idempotency-Key'),
    );
  }

  @Get()
  @ApiOperation({ summary: 'Paginated chat history' })
  @ApiQuery({ name: 'before', required: false })
  history(@Param('id') id: string, @Query('before') before?: string) {
    return this.chat.history(id, before);
  }

  @Delete(':messageId')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @HttpCode(200)
  @ApiOperation({ summary: 'Admin: delete a chat message' })
  deleteMessage(@Param('id') id: string, @Param('messageId') messageId: string) {
    return this.chat.deleteByAdmin(id, messageId);
  }
}
