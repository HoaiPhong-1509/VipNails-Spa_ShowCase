import { Role } from '@prisma/client';

export interface AuthenticatedAdmin {
  id: string;
  email: string;
  role: Role;
}
