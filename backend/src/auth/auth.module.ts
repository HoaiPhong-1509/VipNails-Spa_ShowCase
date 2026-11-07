import { Global, Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { GoogleAuthService } from './google-auth.service';

@Global()
@Module({
  controllers: [AuthController],
  providers: [AuthService, GoogleAuthService],
  exports: [AuthService, GoogleAuthService],
})
export class AuthModule {}
