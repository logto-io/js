import type { NextRequest } from 'next/server';

import type { LogtoNextConfig } from '../src/types.js';

import LogtoClient from './index.js';

const signOut = vi.fn();
const destroy = vi.fn();
const clearAccessToken = vi.fn();
const clearAllTokens = vi.fn();
const getContext = vi.fn();

vi.mock('@logto/node', () => ({
  CookieStorage: vi.fn(function (config: {
    cookieKey: string;
    setCookie: (name: string, value: string, options: { maxAge: number }) => void;
  }) {
    return {
      init: vi.fn(),
      destroy: async () => {
        destroy();
        config.setCookie(config.cookieKey, 'encrypted-empty-session', { maxAge: 14 * 24 * 3600 });
      },
      setItem: async () => {
        config.setCookie(config.cookieKey, 'encrypted-refreshed-session', {
          maxAge: 14 * 24 * 3600,
        });
      },
      removeItem: async () => {
        config.setCookie(config.cookieKey, 'encrypted-updated-session', {
          maxAge: 14 * 24 * 3600,
        });
      },
    };
  }),
}));

type Adapter = {
  navigate: (url: string) => void;
  storage: {
    setItem: (key: string, value: string) => Promise<void>;
    removeItem: (key: string) => Promise<void>;
  };
};

vi.mock('@logto/node/edge', () => ({
  default: vi.fn(function (_: unknown, { navigate, storage }: Adapter) {
    return {
      signOut: async () => {
        await signOut();
        navigate('https://logto.example.com/oidc/session/end');
      },
      clearAccessToken: async () => {
        clearAccessToken();
        await storage.removeItem('accessToken');
      },
      clearAllTokens: async () => {
        clearAllTokens();
        await storage.removeItem('accessToken');
      },
      getContext: async (config: unknown) => getContext(config, storage),
    };
  }),
}));

const config: LogtoNextConfig = {
  appId: 'app-id',
  baseUrl: 'https://app.example.com',
  cookieSecret: 'complex_password_at_least_32_characters_long',
  cookieSecure: false,
  endpoint: 'https://logto.example.com',
};

describe('Next (edge): sign-out', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('returns the remote sign-out redirect with the reset session cookie', async () => {
    const client = new LogtoClient(config);
    const handler = client.handleSignOut();
    const response = await handler(
      new Request('https://app.example.com/api/logto/sign-out') as NextRequest
    );

    expect(response.status).toBe(307);
    expect(response.headers.get('Location')).toBe('https://logto.example.com/oidc/session/end');
    expect(response.headers.get('Set-Cookie')).toContain('logto_app-id=encrypted-empty-session');
    expect(response.headers.get('Set-Cookie')).toContain('Max-Age=1209600');
    expect(destroy).toHaveBeenCalledOnce();
  });

  it('reports the failure and returns the reset session cookie when remote sign-out fails', async () => {
    const signOutError = new Error('OIDC discovery failed');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => true);
    signOut.mockRejectedValueOnce(signOutError);
    const client = new LogtoClient(config);
    const handler = client.handleSignOut();
    const response = await handler(
      new Request('https://app.example.com/api/logto/sign-out') as NextRequest
    );

    expect(response.status).toBe(500);
    expect(response.headers.get('Set-Cookie')).toContain('logto_app-id=encrypted-empty-session');
    expect(response.headers.get('Set-Cookie')).toContain('Max-Age=1209600');
    expect(destroy).toHaveBeenCalledOnce();
    expect(consoleError).toHaveBeenCalledWith('Logto sign-out failed.', signOutError);
    consoleError.mockRestore();
  });
});

describe('Next (edge): token clearing', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('clears cached access tokens and updates the response headers', async () => {
    const client = new LogtoClient(config);
    const headers = new Headers();
    await client.clearAccessToken(new Request('https://app.example.com/api/tokens'), headers);

    expect(clearAccessToken).toHaveBeenCalledOnce();
    expect(headers.get('Set-Cookie')).toContain('logto_app-id=encrypted-updated-session');
  });

  it('clears all local tokens and updates the response headers', async () => {
    const client = new LogtoClient(config);
    const headers = new Headers();
    await client.clearAllTokens(new Request('https://app.example.com/api/tokens'), headers);

    expect(clearAllTokens).toHaveBeenCalledOnce();
    expect(headers.get('Set-Cookie')).toContain('logto_app-id=encrypted-updated-session');
  });
});

describe('Next (edge): user context', () => {
  const context = { isAuthenticated: true, accessToken: 'refreshed-access-token' };

  // `getContext()` saves the refreshed tokens to the storage when the access token has expired
  const mockTokenRefresh = () => {
    getContext.mockImplementationOnce(async (_config: unknown, storage: Adapter['storage']) => {
      await storage.setItem('refreshToken', 'rotated-refresh-token');
      return context;
    });
  };

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('returns the updated session cookie when handleUser refreshes the tokens', async () => {
    mockTokenRefresh();
    const client = new LogtoClient(config);
    const response = await client.handleUser({ getAccessToken: true })(
      new Request('https://app.example.com/api/logto/user') as NextRequest
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/json');
    expect(response.headers.get('Set-Cookie')).toContain(
      'logto_app-id=encrypted-refreshed-session'
    );
    await expect(response.json()).resolves.toEqual(context);
    expect(getContext).toHaveBeenCalledWith({ getAccessToken: true }, expect.anything());
  });

  it('does not set a cookie when handleUser leaves the session unchanged', async () => {
    getContext.mockResolvedValueOnce({ isAuthenticated: false });
    const client = new LogtoClient(config);
    const response = await client.handleUser()(
      new Request('https://app.example.com/api/logto/user') as NextRequest
    );

    expect(response.headers.get('content-type')).toBe('application/json');
    expect(response.headers.has('Set-Cookie')).toBe(false);
    await expect(response.json()).resolves.toEqual({ isAuthenticated: false });
    expect(getContext).toHaveBeenCalledWith({}, expect.anything());
  });

  it('persists the updated session cookie to the headers passed to getLogtoContext', async () => {
    mockTokenRefresh();
    const client = new LogtoClient(config);
    const headers = new Headers();
    const result = await client.getLogtoContext(
      new Request('https://app.example.com/api/user') as NextRequest,
      { getAccessToken: true },
      headers
    );

    expect(result).toEqual(context);
    expect(headers.get('Set-Cookie')).toContain('logto_app-id=encrypted-refreshed-session');
  });

  it('keeps returning the context when getLogtoContext receives no response headers', async () => {
    mockTokenRefresh();
    const client = new LogtoClient(config);

    await expect(
      client.getLogtoContext(new Request('https://app.example.com/api/user') as NextRequest)
    ).resolves.toEqual(context);
  });
});
