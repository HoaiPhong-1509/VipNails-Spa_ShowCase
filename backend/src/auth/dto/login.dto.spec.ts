import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { LoginDto } from './login.dto';

describe('LoginDto Validation', () => {
  it('should pass with valid email and password', async () => {
    const dto = plainToInstance(LoginDto, {
      email: 'admin@example.com',
      password: 'securePassword123',
    });
    const errors = await validate(dto);
    expect(errors.length).toBe(0);
  });

  it('should fail if email is missing', async () => {
    const dto = plainToInstance(LoginDto, { password: 'securePassword123' });
    const errors = await validate(dto);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].property).toBe('email');
  });

  it('should fail if email is invalid', async () => {
    const dto = plainToInstance(LoginDto, {
      email: 'not-an-email',
      password: 'securePassword123',
    });
    const errors = await validate(dto);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].constraints?.isEmail).toBeDefined();
  });

  it('should fail if password is missing', async () => {
    const dto = plainToInstance(LoginDto, { email: 'admin@example.com' });
    const errors = await validate(dto);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].property).toBe('password');
  });

  it('should fail if password is too short', async () => {
    const dto = plainToInstance(LoginDto, {
      email: 'admin@example.com',
      password: 'short',
    });
    const errors = await validate(dto);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].constraints?.minLength).toBeDefined();
  });
});
