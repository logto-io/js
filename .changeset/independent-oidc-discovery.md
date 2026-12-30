---
'@logto/client': patch
---

prevent an interrupted OIDC discovery request from blocking other clients that share the same cache

Each client now fetches discovery metadata independently on a cache miss. Clients still reuse completed results, and concurrent calls on the same client share one request.
