import LogtoClient from './index.js';
import {
  appId,
  createAdapters,
  createClient,
  endpoint,
  fetchOidcConfig,
  mockFetchOidcConfig,
  MockedStorage,
} from './mock.js';

fetchOidcConfig.mockImplementation(mockFetchOidcConfig(1));

describe('LogtoClient cache', () => {
  beforeEach(() => {
    fetchOidcConfig.mockClear();
  });

  it('should memoize fetch promise and cache OpenID config', async () => {
    const logtoClient = createClient(undefined, undefined, true);
    const [config1, config2] = await Promise.all([
      logtoClient.runGetOidcConfig(),
      logtoClient.runGetOidcConfig(),
    ]);
    expect(fetchOidcConfig).toHaveBeenCalledTimes(1);
    expect(config1).toBe(config2);

    const [config3, config4] = await Promise.all([
      logtoClient.runGetOidcConfig(),
      logtoClient.runGetOidcConfig(),
    ]);
    expect(fetchOidcConfig).toHaveBeenCalledTimes(1);
    expect(config3).toBe(config4);
  });

  it('shares completed discovery data while another client is still fetching', async () => {
    const cache = new MockedStorage();
    const newClient = () => new LogtoClient({ endpoint, appId }, { ...createAdapters(), cache });
    // eslint-disable-next-line no-use-extend-native/no-use-extend-native -- Promise.withResolvers is standard in Node 22 and lets us control when discovery settles.
    const pending = Promise.withResolvers<never>();
    fetchOidcConfig.mockReturnValueOnce(pending.promise);

    const first = newClient().getOidcConfig();
    await vi.waitFor(() => {
      expect(fetchOidcConfig).toHaveBeenCalledOnce();
    });

    // The first request may never settle if its runtime ends the invocation.
    const config = await newClient().getOidcConfig();
    expect(config).toHaveProperty('tokenEndpoint');
    await expect(newClient().getOidcConfig()).resolves.toEqual(config);
    expect(fetchOidcConfig).toHaveBeenCalledTimes(2);

    pending.reject(new Error('Request cancelled'));
    await expect(first).rejects.toThrow('Request cancelled');
  });

  it('should retry fetching OpenID config after a failure', async () => {
    fetchOidcConfig.mockRejectedValueOnce(new TypeError('Failed to fetch'));

    const logtoClient = createClient();

    await expect(logtoClient.runGetOidcConfig()).rejects.toThrow('Failed to fetch');
    expect(fetchOidcConfig).toHaveBeenCalledTimes(1);

    await expect(logtoClient.runGetOidcConfig()).resolves.toHaveProperty('tokenEndpoint');
    expect(fetchOidcConfig).toHaveBeenCalledTimes(2);
  });
});
