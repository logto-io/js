# @logto/sveltekit

## 1.1.3

### Patch Changes

- Updated dependencies [c860a75]
  - @logto/node@4.0.4

## 1.1.2

### Patch Changes

- @logto/node@4.0.3

## 1.1.1

### Patch Changes

- @logto/node@4.0.2

## 1.1.0

### Minor Changes

- 36b8d2e: add SvelteKit 3 support with an opt-in for external post-sign-in redirects
  
  Set `allowExternalPostRedirectUri: true` in the `handleLogto` hook configuration to allow external `postRedirectUri` values on SvelteKit 3. The option defaults to `false` and does not affect sign-in or sign-out redirects to Logto. SvelteKit 2 retains its existing redirect behavior.

### Patch Changes

- @logto/node@4.0.1

## 1.0.0

### Major Changes

- db78ef4: require Node.js 22 or later for server-side SDKs

### Minor Changes

- a9dca71: export `decodeAccessToken`, `ReservedResource`, and `CacheKey` from applicable platform SDK package
  roots

### Patch Changes

- 9f877b2: clear local authentication state when remote sign-out cannot start
- Updated dependencies [b694c0e]
- Updated dependencies [a078735]
- Updated dependencies [db78ef4]
- Updated dependencies [3b32030]
- Updated dependencies [a9dca71]
- Updated dependencies [a9dca71]
- Updated dependencies [1b9abbd]
- Updated dependencies [9f877b2]
  - @logto/node@4.0.0

## 0.3.24

### Patch Changes

- Updated dependencies [f09212f]
  - @logto/node@3.1.11

## 0.3.23

### Patch Changes

- @logto/node@3.1.10

## 0.3.22

### Patch Changes

- Updated dependencies [e8d8c44]
  - @logto/node@3.1.9

## 0.3.21

### Patch Changes

- @logto/node@3.1.8

## 0.3.20

### Patch Changes

- @logto/node@3.1.7

## 0.3.19

### Patch Changes

- @logto/node@3.1.6

## 0.3.18

### Patch Changes

- @logto/node@3.1.5

## 0.3.17

### Patch Changes

- @logto/node@3.1.4

## 0.3.16

### Patch Changes

- @logto/node@3.1.3

## 0.3.15

### Patch Changes

- @logto/node@3.1.2

## 0.3.14

### Patch Changes

- d6a900c: bump dependencies for security update
- Updated dependencies [d6a900c]
  - @logto/node@3.1.1

## 0.3.13

### Patch Changes

- Updated dependencies [8c352b5]
  - @logto/node@3.1.0

## 0.3.12

### Patch Changes

- 1fb33d0: force bump for republish
- Updated dependencies [1fb33d0]
  - @logto/node@3.0.3

## 0.3.11

### Patch Changes

- @logto/node@3.0.2

## 0.3.10

### Patch Changes

- 28bc32e: force bump for republish
- Updated dependencies [28bc32e]
  - @logto/node@3.0.1

## 0.3.9

### Patch Changes

- Updated dependencies [9fa75c6]
  - @logto/node@3.0.0

## 0.3.8

### Patch Changes

- @logto/node@2.5.9

## 0.3.7

### Patch Changes

- Updated dependencies [8d0b058]
  - @logto/node@2.5.8

## 0.3.6

### Patch Changes

- @logto/node@2.5.7

## 0.3.5

### Patch Changes

- @logto/node@2.5.6

## 0.3.4

### Patch Changes

- @logto/node@2.5.5

## 0.3.3

### Patch Changes

- @logto/node@2.5.4

## 0.3.2

### Patch Changes

- @logto/node@2.5.3

## 0.3.1

### Patch Changes

- @logto/node@2.5.2

## 0.3.0

### Minor Changes

- dfcfcd6: introduce custom local storage support and error handling for getUserInfo

  1. Introduce a new `storage` option in `hookConfig` that allows a custom local storage to be passed into `logtoClient`. This will supersede the default `CookieStorage` for storing session and token data. If a custom `storage` is provided, the `cookieConfig` settings can be disregarded.
  2. Incorporate a new `onGetUserInfoError` callback in `hookConfig` for custom error handling when `getUserInfo` or `getIdTokenClaims` operations fail. By default, a 500 server error will be thrown.

## 0.2.10

### Patch Changes

- 57894dd: add `svelte` export tag in package.json

  This will provide a hint for `vite-plugin-svelte` to handle `Svelte` libraries in SSR properly.

  - @logto/node@2.5.1

## 0.2.9

### Patch Changes

- Updated dependencies [957a1c9]
  - @logto/node@2.5.0

## 0.2.8

### Patch Changes

- @logto/node@2.4.7

## 0.2.7

### Patch Changes

- @logto/node@2.4.6

## 0.2.6

### Patch Changes

- @logto/node@2.4.5

## 0.2.5

### Patch Changes

- 24d1680: fix: clear access token storage on sign-in
- Updated dependencies [24d1680]
  - @logto/node@2.4.4

## 0.2.4

### Patch Changes

- 76d113f: export more typescript types
- Updated dependencies [76d113f]
  - @logto/node@2.4.3

## 0.2.3

### Patch Changes

- @logto/node@2.4.2

## 0.2.2

### Patch Changes

- @logto/node@2.4.1

## 0.2.1

### Patch Changes

- 0675d61: fix test cases

## 0.2.0

### Minor Changes

- 65fca8c: support `postRedirectUri` to navigate to a URI after sign-in callback

## 0.1.0

### Minor Changes

- 93569a4: add SvleteKit SDK and sample project

### Patch Changes

- Updated dependencies [88495b2]
- Updated dependencies [864caab]
- Updated dependencies [864caab]
- Updated dependencies [26619ed]
  - @logto/node@2.4.0
