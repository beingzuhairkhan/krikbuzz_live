import { ValidationPipe } from '@nestjs/common';
import { SignupDto } from '../../src/auth/dto/auth.dto';

describe('request validation contract', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  const metadata = { type: 'body' as const, metatype: SignupDto };

  it('rejects role escalation during signup', async () => {
    await expect(
      pipe.transform(
        {
          email: 'fan@example.test',
          password: 'strongpassword',
          name: 'Fan',
          role: 'admin',
        },
        metadata,
      ),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('rejects object or array values for email and password', async () => {
    for (const [email, password] of [
      [{ $gt: '' }, 'strongpassword'],
      ['fan@example.test', { $gt: '' }],
      ['fan@example.test', ['strongpassword']],
    ]) {
      await expect(
        pipe.transform({ email, password, name: 'Fan' }, metadata),
      ).rejects.toMatchObject({ status: 400 });
    }
  });
});
