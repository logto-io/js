# Logto Node.js SDK

[![Version](https://img.shields.io/npm/v/@logto/node)](https://www.npmjs.com/package/@logto/node)
[![Build Status](https://github.com/logto-io/js/actions/workflows/main.yml/badge.svg)](https://github.com/logto-io/js/actions/workflows/main.yml)
[![Codecov](https://img.shields.io/codecov/c/github/logto-io/js)](https://app.codecov.io/gh/logto-io/js?branch=master)

The Logto Node.js SDK written in TypeScript.

## Table of Contents
- [Installation](#installation)
- [What is this and how does it work?](#what-is-this-and-how-does-it-work)
- [How to create your own SDK from scratch?](#how-to-create-your-own-sdk-from-scratch)
- [Resources](#resources)

## Installation

### Using npm

```bash
npm install @logto/node
```

### Using yarn

```bash
yarn add @logto/node
```

### Using pnpm

```bash
pnpm add @logto/node
```

## What is this and how does it work?

As the name suggests, Logto Node.js SDK is the foundation of all Logto SDKs that run in Node.js (Express, Next.js, etc.). `@logto/node` extends `@logto/client` and provides a Node.js specific implementation of the client adapters:

- Uses the native Fetch API for HTTP requests.
- Implements `generateCodeChallenge`, `generateCodeVerifier`, `generateState` methods by using `crypto`.

Usually, you are not expected to use it directly in your application, but instead choosing a framework specific SDK that built on top of it. We have already released a set of official SDKs to accelerate your integration. [Check this out](https://docs.logto.io/integrate-logto) and get started!

### Discovery cache

The Node and edge clients cache OIDC discovery metadata in an endpoint-scoped, process-local memory
cache by default. Pass a custom `cache` storage adapter when the cache should be shared or managed by
the application. The deprecated `unstable_cache` property remains supported, and `cache` takes
precedence when both are provided.

Create a client per incoming request. Clients sharing a cache reuse completed discovery results.
On a cache miss, each client fetches its own metadata so an interrupted request cannot block
other clients. Concurrent calls on the same client still share one discovery request.

## How to create your own SDK from scratch?

If Logto does not support your traditional web framework and you want to create your own SDK from scratch, we recommend checking out the SDK specification first. You can also refer to our [Express SDK](https://github.com/logto-io/js/tree/master/packages/express) and [Next.js SDK](https://github.com/logto-io/js/tree/master/packages/next) to learn more about the implementation details.

### Prerequisites
- Basic understanding of Node.js and TypeScript
- Familiarity with your target web framework
- Understanding of OAuth 2.0 and OpenID Connect concepts

### Step 1: Set up the project

The examples use Node.js HTTP handlers and the `cookie` package. Install `@logto/node` and
`cookie@1`. In `config.ts`, export your app's `config` (`LogtoConfig`) and a secret
`cookieEncryptionKey`. These settings can be shared across requests.

### Step 2: Create storage for each request

Each `CookieStorage` instance holds one user's session. Read the cookie from the current
request and write changes to its response.

```typescript
// storage.ts
import type { IncomingMessage, ServerResponse } from 'node:http';
import { CookieStorage } from '@logto/node';
import { parse, serialize } from 'cookie';
import { cookieEncryptionKey } from './config.js';

export const createStorage = (request: IncomingMessage, response: ServerResponse) =>
  new CookieStorage({
    encryptionKey: cookieEncryptionKey,
    isSecure: false, // Use true for HTTPS.
    getCookie: (name) => parse(request.headers.cookie ?? '')[name],
    setCookie: (name, value, options) => {
      response.setHeader('Set-Cookie', serialize(name, value, options));
    },
  });
```

By default, the cookie holds the encrypted session. If the session is too large for a cookie,
you can keep the data in a server-side store such as Redis and put only the session ID in the
cookie. For example, replace `encryptionKey: cookieEncryptionKey` with `sessionWrapper` in
`createStorage` and use your store's `KVAdapter` implementation.

```typescript
import { createKVSessionWrapper } from '@logto/node';
import { kv } from './kv.js';

const sessionWrapper = createKVSessionWrapper(kv);
```

### Step 3: Create the client and handle redirects

Call `storage.init()` to load the incoming session before using the client. Keep the client,
storage, and redirect callback local to the request.

```typescript
// client.ts
import type { IncomingMessage, ServerResponse } from 'node:http';
import NodeClient from '@logto/node';
import { config } from './config.js';
import { createStorage } from './storage.js';

export const createClient = async (request: IncomingMessage, response: ServerResponse) => {
  const storage = createStorage(request, response);
  await storage.init();

  return new NodeClient(config, {
    storage,
    navigate: (url) => {
      response.writeHead(302, { Location: url });
      response.end();
    },
  });
};
```

### Step 4: Use the client to sign in

Register this handler for `/sign-in` and add the callback URL to your app's redirect URIs in Logto.
The examples assume your router handles errors from async handlers.

```typescript
import type { RequestListener } from 'node:http';
import { createClient } from './client.js';

export const signIn: RequestListener = async (request, response) => {
  const client = await createClient(request, response);
  await client.signIn({ redirectUri: 'http://localhost:3000/callback' });
};
```

### Step 5: Handle the sign-in callback

The browser returns to `/callback` in a new request. Create a fresh client to load the sign-in
session from the cookie and pass the full callback URL to `handleSignInCallback`.

```typescript
import type { RequestListener } from 'node:http';
import { createClient } from './client.js';

export const callback: RequestListener = async (request, response) => {
  const client = await createClient(request, response);
  const url = new URL(request.url ?? '/', 'http://localhost:3000');
  await client.handleSignInCallback(url.href);
  response.writeHead(302, { Location: '/' });
  response.end();
};
```

### Step 6: Implement sign out and other methods

Create a client in the sign-out handler as in Step 4, then call `await client.signOut()`.
The client clears the session and uses the same navigation adapter to redirect the user.

### Step 7: Retrieve user information and protect resources

Use `getContext()` to check the session before serving a protected route.

```typescript
import type { RequestListener } from 'node:http';
import { createClient } from './client.js';

export const profile: RequestListener = async (request, response) => {
  const client = await createClient(request, response);
  const { isAuthenticated, claims } = await client.getContext();

  if (!isAuthenticated) {
    response.writeHead(302, { Location: '/sign-in' });
    response.end();
    return;
  }

  response.end(claims?.sub);
};
```

### Awesome unofficial SDKs

We have a list of awesome implementations of Logto SDK:

- [Astro SDK](https://github.com/RyzeKit/astro-logto-auth-example)

We are grateful for the amazing Logto community!

## Resources

[![Website](https://img.shields.io/badge/website-logto.io-8262F8.svg)](https://logto.io/)
[![Docs](https://img.shields.io/badge/docs-logto.io-green.svg)](https://docs.logto.io/sdk/JavaScript/node/)
[![Discord](https://img.shields.io/discord/965845662535147551?logo=discord&logoColor=ffffff&color=7389D8&cacheSeconds=600)](https://discord.gg/UEPaF3j5e6)
