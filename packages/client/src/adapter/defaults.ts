import { LogtoError } from '@logto/js';
import type { JWTVerifyGetKey } from 'jose';
import { jwtVerify, createRemoteJWKSet } from 'jose';

import { type StandardLogtoClient } from '../client.js';

import { type JwtVerifier } from './types.js';

export const defaultClockTolerance = 300; // 5 minutes

export const buildRemoteJwkSetOptions = (requestTimeoutMs?: number) =>
  requestTimeoutMs === undefined ? undefined : { timeoutDuration: requestTimeoutMs };

export const verifyIdToken = async (
  idToken: string,
  clientId: string,
  issuer: string,
  jwks: JWTVerifyGetKey,
  clockTolerance = defaultClockTolerance
) => {
  const result = await jwtVerify(idToken, jwks, { audience: clientId, issuer, clockTolerance });

  if (Math.abs((result.payload.iat ?? 0) - Date.now() / 1000) > clockTolerance) {
    throw new LogtoError('id_token.invalid_iat');
  }
};

type RemoteJwkSet = ReturnType<typeof createRemoteJWKSet>;

export class DefaultJwtVerifier implements JwtVerifier {
  protected getJwtVerifyGetKey?: JWTVerifyGetKey;
  private remoteJwkSet?: RemoteJwkSet;

  constructor(
    protected client: StandardLogtoClient,
    public readonly clockTolerance = defaultClockTolerance
  ) {}

  async prefetchJwks(): Promise<void> {
    if (this.getJwtVerifyGetKey && this.getJwtVerifyGetKey !== this.remoteJwkSet) {
      return;
    }

    const jwks = await this.getOrCreateRemoteJwkSet();

    if (jwks.fresh || jwks.reloading) {
      return;
    }

    await jwks.reload();
  }

  async verifyIdToken(idToken: string): Promise<void> {
    const { appId } = this.client.logtoConfig;
    const { issuer } = await this.client.getOidcConfig();
    const jwks = this.getJwtVerifyGetKey ?? (await this.getOrCreateRemoteJwkSet());

    await verifyIdToken(idToken, appId, issuer, jwks, this.clockTolerance);
  }

  private async getOrCreateRemoteJwkSet(): Promise<RemoteJwkSet> {
    if (!this.remoteJwkSet) {
      const { requestTimeoutMs } = this.client.logtoConfig;
      const { jwksUri } = await this.client.getOidcConfig();
      const remoteJwkSetOptions = buildRemoteJwkSetOptions(requestTimeoutMs);

      this.remoteJwkSet ||= createRemoteJWKSet(new URL(jwksUri), remoteJwkSetOptions);
      this.getJwtVerifyGetKey ||= this.remoteJwkSet;
    }

    return this.remoteJwkSet;
  }
}
