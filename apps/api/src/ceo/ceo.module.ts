import { Module } from '@nestjs/common';
import { CeoController } from './ceo.controller';
import { CeoService } from './ceo.service';

@Module({
  controllers: [CeoController],
  providers: [CeoService],
  exports: [CeoService],
})
export class CeoModule {}
