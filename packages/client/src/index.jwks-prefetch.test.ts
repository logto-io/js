import { UserScope } from '@logto/js';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import nock from 'nock';

import { DefaultJwtVerifier } from './adapter/defaults.js';
import LogtoClient from './index.js';
import {
  appId,
  createAdapters,
  endpoint,
  issuer,
  mockedCodeVerifier,
  mockedState,
  MockedStorage,
  nocked,
  redirectUri,
  requester,
} from './mock.js';

type Deferred<T = void> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
};

const createDeferred = <T = void>(): Deferred<T> => {
  const holder: { resolve?: (value: T) => void; reject?: (reason?: unknown) => void } = {};
  const promise = new Promise<T>((resolve, reject) => {
    // eslint-disable-next-line @silverhand/fp/no-mutation
    holder.resolve = resolve;
    // eslint-disable-next-line @silverhand/fp/no-mutation
    holder.reject = reject;
  });

  return {
    promise,
    resolve: (value: T) => {
      holder.resolve?.(value);
    },
    reject: (reason?: unknown) => {
      holder.reject?.(reason);
    },
  };
};

const createSignedIdToken = async () => {
  const alg = 'RS256';
  const { privateKey, publicKey } = await generateKeyPair(alg);
  const jwk = await exportJWK(publicKey);
  const signedIdToken = await new SignJWT({})
    .setProtectedHeader({ alg })
    .setIssuer(issuer)
    .setSubject('user_id')
    .setAudience(appId)
    .setExpirationTime('2h')
    .setIssuedAt()
    .sign(privateKey);

  return { jwk, signedIdToken };
};

// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
const isNodeEnvironment = () => globalThis.window === undefined;

const originalFetch = globalThis.fetch;

type JwksMockController = {
  getFetchCount: () => number;
  waitForFetch: (index: number) => Promise<void>;
  resolveFetch: (index: number) => void;
  rejectFetch: (index: number, error?: Error) => void;
};

const mockControlledJwks = (jwk: unknown): JwksMockController => {
  const state = { fetchCount: 0 };
  const started: Deferred[] = [createDeferred(), createDeferred(), createDeferred()];
  const gates: Array<Deferred<'ok' | Error>> = [
    createDeferred(),
    createDeferred(),
    createDeferred(),
  ];

  const handleRequest = async (): Promise<'ok' | Error> => {
    const index = state.fetchCount;
    // eslint-disable-next-line @silverhand/fp/no-mutation
    state.fetchCount += 1;
    started[index]?.resolve();
    const gate = gates[index];
    return gate ? gate.promise : 'ok';
  };

  if (isNodeEnvironment()) {
    nock.cleanAll();
    nocked
      .get('/oidc/jwks')
      .times(10)
      .reply(async () => {
        const outcome = await handleRequest();

        if (outcome instanceof Error) {
          return [500, { error: outcome.message }];
        }

        return [200, { keys: [jwk] }];
      });
  } else {
    // eslint-disable-next-line @silverhand/fp/no-mutation
    globalThis.fetch = vi.fn(async () => {
      const outcome = await handleRequest();

      if (outcome instanceof Error) {
        return new Response(JSON.stringify({ error: outcome.message }), { status: 500 });
      }

      return new Response(JSON.stringify({ keys: [jwk] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;
  }

  return {
    getFetchCount: () => state.fetchCount,
    waitForFetch: async (index: number) => {
      await started[index]?.promise;
    },
    resolveFetch: (index: number) => {
      gates[index]?.resolve('ok');
    },
    rejectFetch: (index: number, error = new Error('JWKS fetch failed')) => {
      gates[index]?.resolve(error);
    },
  };
};

const withTimeout = async (promise: Promise<void>, message: string) =>
  Promise.race([
    promise,
    new Promise<never>((_resolve, reject) => {
      setTimeout(() => {
        reject(new Error(message));
      }, 200);
    }),
  ]);

describe('LogtoClient parallel JWKS prefetch', () => {
  afterEach(() => {
    if (isNodeEnvironment()) {
      nock.cleanAll();
      nocked.get('*');
    } else {
      // eslint-disable-next-line @silverhand/fp/no-mutation
      globalThis.fetch = originalFetch;
    }
    requester.mockReset();
  });

  it('starts fetching JWKS in parallel with token refresh and reuses the cached keys', async () => {
    const { jwk, signedIdToken } = await createSignedIdToken();
    const jwksMock = mockControlledJwks(jwk);
    const tokenRequestStarted = createDeferred();
    const tokenResponseGate = createDeferred();

    requester.mockImplementationOnce(async () => {
      tokenRequestStarted.resolve();
      await tokenResponseGate.promise;
      return {
        accessToken: 'refreshed_access_token',
        refreshToken: 'refreshed_refresh_token',
        idToken: signedIdToken,
        scope: 'openid',
        expiresIn: 3600,
      };
    });

    const storage = new MockedStorage({
      idToken: 'initial_id_token',
      refreshToken: 'initial_refresh_token',
    });
    const client = new LogtoClient({ endpoint, appId }, { ...createAdapters(), storage });

    const tokenPromise = client.getAccessToken();

    await tokenRequestStarted.promise;
    // JWKS fetch must already begin while the token refresh request is still in flight.
    await withTimeout(
      jwksMock.waitForFetch(0),
      'Expected JWKS fetch to start in parallel with token refresh'
    );

    expect(jwksMock.getFetchCount()).toBe(1);

    jwksMock.resolveFetch(0);
    tokenResponseGate.resolve();

    await expect(tokenPromise).resolves.toBe('refreshed_access_token');
    await expect(storage.getItem('idToken')).resolves.toBe(signedIdToken);
    expect(jwksMock.getFetchCount()).toBe(1);

    // Subsequent refresh should not trigger another JWKS fetch while keys are still fresh.
    await client.clearAccessToken();
    requester.mockResolvedValueOnce({
      accessToken: 'second_access_token',
      idToken: signedIdToken,
      scope: 'openid',
      expiresIn: 3600,
    });
    await expect(client.getAccessToken()).resolves.toBe('second_access_token');
    expect(jwksMock.getFetchCount()).toBe(1);
  });

  it('starts fetching JWKS in parallel with authorization code exchange and deduplicates in-flight fetch', async () => {
    const { jwk, signedIdToken } = await createSignedIdToken();
    const jwksMock = mockControlledJwks(jwk);
    const tokenRequestStarted = createDeferred();
    const tokenResponseGate = createDeferred();

    requester.mockImplementationOnce(async () => {
      tokenRequestStarted.resolve();
      await tokenResponseGate.promise;
      return {
        accessToken: 'callback_access_token',
        refreshToken: 'callback_refresh_token',
        idToken: signedIdToken,
        scope: 'openid',
        expiresIn: 3600,
      };
    });

    const storage = new MockedStorage();
    const client = new LogtoClient({ endpoint, appId }, { ...createAdapters(), storage });
    await client.signIn(redirectUri);

    const callbackUri = `${redirectUri}?code=code_value&state=${mockedState}&codeVerifier=${mockedCodeVerifier}`;
    const callbackPromise = client.handleSignInCallback(callbackUri);

    await tokenRequestStarted.promise;
    await withTimeout(
      jwksMock.waitForFetch(0),
      'Expected JWKS fetch to start in parallel with authorization code exchange'
    );

    expect(jwksMock.getFetchCount()).toBe(1);

    // Resolve token response BEFORE JWKS finishes to confirm verifyIdToken shares the in-flight fetch.
    tokenResponseGate.resolve();
    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });
    jwksMock.resolveFetch(0);

    await expect(callbackPromise).resolves.toBeUndefined();
    await expect(storage.getItem('idToken')).resolves.toBe(signedIdToken);
    expect(jwksMock.getFetchCount()).toBe(1);
  });

  it('does not prefetch JWKS for resource or organization token refreshes', async () => {
    const { jwk } = await createSignedIdToken();
    const jwksMock = mockControlledJwks(jwk);

    requester.mockResolvedValue({
      accessToken: 'scoped_access_token',
      expiresIn: 3600,
    });

    const storage = new MockedStorage({
      idToken: 'initial_id_token',
      refreshToken: 'initial_refresh_token',
    });
    const client = new LogtoClient(
      { endpoint, appId, scopes: [UserScope.Organizations] },
      { ...createAdapters(), storage }
    );

    await expect(client.getAccessToken('https://api.example.com')).resolves.toBe(
      'scoped_access_token'
    );
    await expect(client.getOrganizationToken('org_1')).resolves.toBe('scoped_access_token');
    expect(jwksMock.getFetchCount()).toBe(0);
  });

  it('recovers cleanly when JWKS prefetch fails before verifyIdToken runs', async () => {
    const { jwk, signedIdToken } = await createSignedIdToken();
    const jwksMock = mockControlledJwks(jwk);
    const tokenRequestStarted = createDeferred();
    const tokenResponseGate = createDeferred();

    requester.mockImplementationOnce(async () => {
      tokenRequestStarted.resolve();
      await tokenResponseGate.promise;
      return {
        accessToken: 'recovered_access_token',
        idToken: signedIdToken,
        scope: 'openid',
        expiresIn: 3600,
      };
    });

    const storage = new MockedStorage({
      idToken: 'initial_id_token',
      refreshToken: 'initial_refresh_token',
    });
    const client = new LogtoClient({ endpoint, appId }, { ...createAdapters(), storage });

    const tokenPromise = client.getAccessToken();

    await tokenRequestStarted.promise;
    await withTimeout(jwksMock.waitForFetch(0), 'Expected initial JWKS prefetch to start');

    // Fail the speculative prefetch before the token response arrives.
    jwksMock.rejectFetch(0, new Error('transient 500'));
    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });

    // Now return the token response; verifyIdToken should retry JWKS and succeed.
    tokenResponseGate.resolve();
    await withTimeout(jwksMock.waitForFetch(1), 'Expected verifyIdToken to retry JWKS fetch');
    jwksMock.resolveFetch(1);

    await expect(tokenPromise).resolves.toBe('recovered_access_token');
    expect(jwksMock.getFetchCount()).toBe(2);
  });

  it('surfaces the JWKS failure when the shared in-flight prefetch rejects during verifyIdToken', async () => {
    const { jwk, signedIdToken } = await createSignedIdToken();
    const jwksMock = mockControlledJwks(jwk);
    const tokenRequestStarted = createDeferred();
    const tokenResponseGate = createDeferred();

    requester.mockImplementationOnce(async () => {
      tokenRequestStarted.resolve();
      await tokenResponseGate.promise;
      return {
        accessToken: 'access_token_value',
        idToken: signedIdToken,
        scope: 'openid',
        expiresIn: 3600,
      };
    });

    const storage = new MockedStorage({
      idToken: 'initial_id_token',
      refreshToken: 'initial_refresh_token',
    });
    const client = new LogtoClient({ endpoint, appId }, { ...createAdapters(), storage });

    const tokenPromise = client.getAccessToken();

    await tokenRequestStarted.promise;
    await withTimeout(jwksMock.waitForFetch(0), 'Expected JWKS prefetch to start');

    // Resolve the token response first so verifyIdToken awaits the in-flight prefetch, then fail it.
    tokenResponseGate.resolve();
    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });
    jwksMock.rejectFetch(0, new Error('upstream 500'));

    await expect(tokenPromise).rejects.toThrow();
    expect(jwksMock.getFetchCount()).toBe(1);
  });

  it('does not issue a remote JWKS fetch when a subclass supplies a custom getJwtVerifyGetKey', async () => {
    const { jwk } = await createSignedIdToken();
    const jwksMock = mockControlledJwks(jwk);

    class CustomKeyVerifier extends DefaultJwtVerifier {
      constructor(client: LogtoClient) {
        super(client);
        this.getJwtVerifyGetKey = vi.fn();
      }
    }

    const client = new LogtoClient(
      { endpoint, appId },
      createAdapters(),
      (standardClient) => new CustomKeyVerifier(standardClient as LogtoClient)
    );

    await client.jwtVerifier.prefetchJwks?.();
    expect(jwksMock.getFetchCount()).toBe(0);
  });

  it('works with custom JwtVerifier implementations that omit prefetchJwks', async () => {
    const verifyIdTokenMock = vi.fn();
    requester.mockResolvedValueOnce({
      accessToken: 'custom_verifier_access_token',
      idToken: 'custom_id_token',
      scope: 'openid',
      expiresIn: 3600,
    });

    const storage = new MockedStorage({
      idToken: 'initial_id_token',
      refreshToken: 'initial_refresh_token',
    });
    const client = new LogtoClient({ endpoint, appId }, { ...createAdapters(), storage }, () => ({
      verifyIdToken: verifyIdTokenMock,
    }));

    await expect(client.getAccessToken()).resolves.toBe('custom_verifier_access_token');
    expect(verifyIdTokenMock).toHaveBeenCalledWith('custom_id_token');
  });
});
