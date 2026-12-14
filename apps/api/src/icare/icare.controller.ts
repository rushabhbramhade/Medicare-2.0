import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthGuard } from '../common/auth.guard';
import { IcareAttachmentDto, IcareChatDto } from './icare.dto';
import { IcareService } from './icare.service';
import { SymptomIntakeDto } from './symptom.dto';

@Controller('api/v1/icare')
@UseGuards(AuthGuard)
export class IcareController {
  constructor(private readonly icare: IcareService) {}

  @Post('chat')
  chat(@Body() dto: IcareChatDto) {
    return this.icare.chat(dto);
  }

  @Post('chat-with-attachments')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 25 * 1024 * 1024 } }))
  chatWithAttachments(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: IcareAttachmentDto,
  ) {
    if (!file) throw new BadRequestException('Attach a PDF, image or text file.');
    return this.icare.chatWithAttachments(file, dto);
  }

  @Post('symptom-intake')
  symptomIntake(@Body() dto: SymptomIntakeDto) {
    return this.icare.symptomIntake(dto);
  }

  @Get('status')
  status() {
    return this.icare.status();
  }
}
