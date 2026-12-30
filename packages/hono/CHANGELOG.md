# @logto/hono

## 0.1.3

### Patch Changes

- Updated dependencies [c860a75]
  - @logto/node@4.0.4

## 0.1.2

### Patch Changes

- @logto/node@4.0.3

## 0.1.1

### Patch Changes

- @logto/node@4.0.2

## 0.1.0

### Minor Changes

- 716a3ec: add Hono framework support
  
  Add `handleAuthRoutes` for the standard sign-in, sign-up, callback, and sign-out routes, plus a
  `withLogto` middleware that exposes the Logto context as `c.var.logto`. Sessions are encrypted and
  stored in cookies via `CookieStorage` from `@logto/node`.
