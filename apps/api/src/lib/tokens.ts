import { jwtVerify, SignJWT, errors as joseErrors } from 'jose';
import { ROLES, SCOPE_LEVELS, type Role, type ScopeLevel } from '@khel/core';
import type { AuthUser } from '../policy/types';
import { UnauthorizedError } from './errors';

const AUDIENCE = 'khel-api';

export class TokenSigner {
  private readonly key: Uint8Array;
  constructor(
    secret: string,
    private readonly issuer: string,
  ) {
    this.key = new TextEncoder().encode(secret);
  }

  async sign(user: AuthUser, ttlSeconds: number): Promise<string> {
    return new SignJWT({
      pos: user.positionId,
      role: user.role,
      sl: user.scopeLevel,
      sid: user.scopeId,
      dev: user.deviceId,
      demo: user.demo,
    })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(user.userId)
      .setIssuer(this.issuer)
      .setAudience(AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(Math.floor(Date.now() / 1000) + ttlSeconds)
      .sign(this.key);
  }

  async verify(token: string): Promise<AuthUser> {
    try {
      const { payload: p } = await jwtVerify(token, this.key, {
        issuer: this.issuer,
        audience: AUDIENCE,
        algorithms: ['HS256'],
      });
      if (
        typeof p.sub !== 'string' ||
        typeof p.pos !== 'string' ||
        !ROLES.includes(p.role as Role) ||
        !SCOPE_LEVELS.includes(p.sl as ScopeLevel)
      ) {
        throw new UnauthorizedError('Invalid session');
      }
      return {
        userId: p.sub,
        positionId: p.pos,
        role: p.role as Role,
        scopeLevel: p.sl as ScopeLevel,
        scopeId: typeof p.sid === 'string' ? p.sid : null,
        deviceId: typeof p.dev === 'string' ? p.dev : null,
        demo: p.demo === true,
      };
    } catch (err) {
      if (err instanceof UnauthorizedError) throw err;
      if (err instanceof joseErrors.JWTExpired) throw new UnauthorizedError('Session expired');
      throw new UnauthorizedError('Invalid session');
    }
  }
}
