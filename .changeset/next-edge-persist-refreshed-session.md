---
'@logto/next': patch
---

return the updated session cookie from the edge runtime `handleUser` when the tokens are refreshed

`getLogtoContext` from `@logto/next/edge` now accepts an optional `responseHeaders` parameter to persist the updated session cookie, same as `clearAccessToken` and `clearAllTokens`.
