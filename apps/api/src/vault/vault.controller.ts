import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthGuard } from '../common/auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { AuthenticatedUser } from '../common/types';
import { AnalyzeDocumentDto } from './vault.dto';
import { VaultService } from './vault.service';

@Controller('api/v1/vault/documents')
@UseGuards(AuthGuard)
export class VaultController {
  constructor(private readonly vault: VaultService) {}

  @Post()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 25 * 1024 * 1024 } }))
  upload(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File,
    @Body('label') label?: string,
  ) {
    return this.vault.upload(user, file, label);
  }

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.vault.list(user);
  }

  @Get('analyzer/status')
  analyzerStatus() {
    return this.vault.analyzerStatus();
  }

  @Post(':id/analyze')
  analyze(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: AnalyzeDocumentDto,
  ) {
    return this.vault.analyze(user, id, dto);
  }

  @Get(':id/analyses')
  analyses(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.vault.listAnalyses(user, id);
  }

  @Get(':id/access')
  access(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Query('download') download?: string,
  ) {
    return this.vault.createAccessUrl(user, id, download === '1' || download === 'true');
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.vault.remove(user, id);
  }
}
