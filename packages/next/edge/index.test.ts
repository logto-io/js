import type { NextRequest } from 'next/server';

import type { LogtoNextConfig } from '../src/types.js';

import LogtoClient from './index.js';

const signOut = vi.fn();
const handleSignInCallback = vi.fn();
const destroy = vi.fn();
const clearAccessToken = vi.fn();
const clearAllTokens = vi.fn();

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
  storage: { removeItem: (key: string) => Promise<void> };
};

vi.mock('@logto/node/edge', () => ({
  default: vi.fn(function (_: unknown, { navigate, storage }: Adapter) {
    return {
      handleSignInCallback: async (url: string) => {
        await handleSignInCallback(url, navigate);
      },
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

describe('Next (edge): sign-in callback', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('redirects to the configured redirect target by default', async () => {
    const client = new LogtoClient(config);
    const response = await client.handleSignInCallback()(
      new Request('https://app.example.com/api/logto/sign-in-callback?code=abc') as NextRequest
    );

    expect(response.status).toBe(307);
    expect(response.headers.get('Location')).toBe('https://app.example.com');
  });

  it('redirects to the custom redirect target when no postRedirectUri is navigated to', async () => {
    const client = new LogtoClient(config);
    const response = await client.handleSignInCallback('https://app.example.com/home')(
      new Request('https://app.example.com/api/logto/sign-in-callback?code=abc') as NextRequest
    );

    expect(response.headers.get('Location')).toBe('https://app.example.com/home');
  });

  it('redirects to the postRedirectUri when the node client navigates during the callback', async () => {
    const postRedirectUri = 'https://app.example.com/dashboard';
    handleSignInCallback.mockImplementationOnce((_url: string, navigate: (url: string) => void) => {
      navigate(postRedirectUri);
    });
    const client = new LogtoClient(config);
    const response = await client.handleSignInCallback('https://app.example.com/home')(
      new Request('https://app.example.com/api/logto/sign-in-callback?code=abc') as NextRequest
    );

    expect(response.status).toBe(307);
    expect(response.headers.get('Location')).toBe(postRedirectUri);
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
