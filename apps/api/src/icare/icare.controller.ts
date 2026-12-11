import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../common/auth.guard';
import { IcareChatDto } from './icare.dto';
import { IcareService } from './icare.service';

@Controller('api/v1/icare')
@UseGuards(AuthGuard)
export class IcareController {
  constructor(private readonly icare: IcareService) {}

  @Post('chat')
  chat(@Body() dto: IcareChatDto) {
    return this.icare.chat(dto);
  }

  @Get('status')
  status() {
    return this.icare.status();
  }
}
