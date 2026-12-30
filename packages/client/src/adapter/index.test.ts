import type { Requester } from '@logto/js';

import { createAdapters, MockedStorage } from '../mock.js';

import { CacheKey, type ClientAdapter, ClientAdapterInstance, PersistKey } from './index.js';

const createAdapterWithoutTransport = (): ClientAdapter => {
  const adapters = createAdapters();

  return {
    storage: adapters.storage,
    navigate: adapters.navigate,
    generateState: adapters.generateState,
    generateCodeVerifier: adapters.generateCodeVerifier,
    generateCodeChallenge: adapters.generateCodeChallenge,
  };
};

describe('ClientAdapterInstance', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses native fetch when no transport is provided', async () => {
    const fetchTransport = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(Response.json({ source: 'native' }));
    const adapterInstance = new ClientAdapterInstance(createAdapterWithoutTransport());

    await expect(adapterInstance.requester('https://logto.example.com')).resolves.toEqual({
      source: 'native',
    });
    expect(fetchTransport).toHaveBeenCalledOnce();
  });

  it('preserves a legacy requester without applying request options', () => {
    const legacyRequester = vi.fn() as unknown as Requester;
    const adapterInstance = new ClientAdapterInstance(
      {
        ...createAdapterWithoutTransport(),
        requester: legacyRequester,
      },
      { requestTimeoutMs: 1000 }
    );

    expect(adapterInstance.requester).toBe(legacyRequester);
  });

  it('prefers fetch when both fetch and a legacy requester are provided', async () => {
    const legacyRequester = vi.fn() as unknown as Requester;
    const fetchTransport = vi.fn(async () => Response.json({ source: 'fetch' }));
    const adapterInstance = new ClientAdapterInstance({
      ...createAdapters(),
      fetch: fetchTransport,
      requester: legacyRequester,
    });

    await expect(adapterInstance.requester('https://logto.example.com')).resolves.toEqual({
      source: 'fetch',
    });
    expect(fetchTransport).toHaveBeenCalledOnce();
    expect(legacyRequester).not.toHaveBeenCalled();
  });

  it('should be able to set storage item', async () => {
    const adapterInstance = new ClientAdapterInstance(createAdapters(true));
    await adapterInstance.setStorageItem(PersistKey.AccessToken, 'value');
    expect(await adapterInstance.storage.getItem(PersistKey.AccessToken)).toBe('value');
  });

  it('should be able to remove storage item', async () => {
    const adapterInstance = new ClientAdapterInstance(createAdapters(true));
    await adapterInstance.setStorageItem(PersistKey.AccessToken, 'value');
    await adapterInstance.setStorageItem(PersistKey.AccessToken, null);
    expect(await adapterInstance.storage.getItem(PersistKey.AccessToken)).toBeNull();
  });

  it('should be able get cached object', async () => {
    const adapterInstance = new ClientAdapterInstance(createAdapters(true));
    await adapterInstance.cache?.setItem(CacheKey.OpenidConfig, JSON.stringify({ test: 'test' }));
    expect(await adapterInstance.getCachedObject(CacheKey.OpenidConfig)).toEqual({ test: 'test' });
  });

  it('treats malformed cached JSON as a miss', async () => {
    const adapterInstance = new ClientAdapterInstance(createAdapters(true));
    await adapterInstance.cache?.setItem(CacheKey.OpenidConfig, 'not-json');
    const getter = vi.fn(async () => ({ test: 'recovered' }));

    await expect(adapterInstance.getWithCache(CacheKey.OpenidConfig, getter)).resolves.toEqual({
      test: 'recovered',
    });
    expect(getter).toHaveBeenCalledOnce();
  });

  it('supports the deprecated cache alias', () => {
    const unstableCache = new MockedStorage();
    const adapterInstance = new ClientAdapterInstance({
      ...createAdapters(),
      cache: undefined,
      unstable_cache: unstableCache,
    });

    expect(adapterInstance.cache).toBe(unstableCache);
    expect(adapterInstance.unstable_cache).toBe(unstableCache);
  });

  it('prefers the stable cache when both cache properties are provided', () => {
    const cache = new MockedStorage();
    const adapterInstance = new ClientAdapterInstance({
      ...createAdapters(),
      cache,
      unstable_cache: new MockedStorage(),
    });

    expect(adapterInstance.cache).toBe(cache);
    expect(adapterInstance.unstable_cache).toBe(cache);
  });

  it('should be able get with cache and directly return the cached value when needed', async () => {
    const adapterInstance = new ClientAdapterInstance(createAdapters(true));
    const spy = vi.spyOn(adapterInstance, 'getWithCache');
    const getter = vi.fn().mockResolvedValue({ test: 'test' });

    expect(await adapterInstance.getWithCache(CacheKey.OpenidConfig, getter)).toEqual({
      test: 'test',
    });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(getter).toHaveBeenCalledTimes(1);
    expect(await adapterInstance.cache?.getItem(CacheKey.OpenidConfig)).toBe(
      JSON.stringify({
        test: 'test',
      })
    );

    expect(await adapterInstance.getWithCache(CacheKey.OpenidConfig, getter)).toEqual({
      test: 'test',
    });
    expect(spy).toHaveBeenCalledTimes(2);
    expect(getter).toHaveBeenCalledTimes(1);
  });

  it('keeps successful results when concurrent cache writes fail', async () => {
    const cache = new MockedStorage();
    vi.spyOn(cache, 'setItem').mockRejectedValue(new Error('Cache unavailable'));
    const first = new ClientAdapterInstance({ ...createAdapters(), cache });
    const second = new ClientAdapterInstance({ ...createAdapters(), cache });

    await expect(
      Promise.all([
        first.getWithCache(CacheKey.OpenidConfig, async () => ({ value: 'first' })),
        second.getWithCache(CacheKey.OpenidConfig, async () => ({ value: 'second' })),
      ])
    ).resolves.toEqual([{ value: 'first' }, { value: 'second' }]);
    expect(cache.setItem).toHaveBeenCalledTimes(2);
  });
});
