export class JwtPayload {
  sub!: string;
  email!: string;
  role!: 'fan' | 'admin';
  iat?: number;
  exp?: number;
  iss?: string;
  aud?: string;
}
