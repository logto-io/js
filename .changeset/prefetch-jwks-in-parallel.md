---
'@logto/client': patch
---

Prefetch JWKS in parallel with token refresh and sign-in callback token requests in `DefaultJwtVerifier`, eliminating an extra sequential network round-trip before ID token verification.
