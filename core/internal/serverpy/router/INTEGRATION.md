# router: the public port

Package `core/internal/serverpy/router` is the reverse proxy on the port users open. Each proxied engine or extension is
reached at `/<pkg>` and forwarded to a local upstream. `/` is the React UI, an in-process handler (`AddHandler`, path not
stripped) that the supervisor mounts while the UI runs. The launcher builds the router (`launcher/serverpy.go`), and
`extprocs` adds and removes engine routes on it directly. `SetActivity` tells `extprocs` which engines are in use, for
idle stop.

## Where it listens

- Host and port are `server_name` and `server_port` of `config.json`; `--docker` makes them `0.0.0.0` and 7770.
  `BindHost` maps "" to `127.0.0.1`, so an unset name never exposes the router to the network.
- With the UI in the router, `TTS_GO_PROXY_LISTEN=lan` widens a loopback `server_name` to `0.0.0.0`.
- With `ssl_certfile` and `ssl_keyfile` in `config.json` the router serves HTTPS and upstreams stay plain HTTP
  (certificate and key handling: `launcher/tlslisten.go`).
- While the UI is stopped, `GET /` answers 503. With `--no-react` or `TTS_FRONT_IN_ROUTER=0` the UI is not mounted here
  and `/` is a page linking to the React port.

## Routing

- The longest prefix wins: a path matches when it equals the prefix or starts with the prefix plus `/`. The `/` route is
  the catch-all.
- A proxied prefix is stripped before forwarding. The rest of the escaped path and the query string are kept byte for
  byte.
- `Host` is passed through; `X-Forwarded-Host` and `X-Forwarded-Proto` (`http`/`https`, WebSockets too) are set. A
  client's `Forwarded` and `X-Forwarded-For` pass through unchanged and nothing is added to them. Hop-by-hop headers are
  dropped.
- Bodies, `Content-Encoding` and `Content-Length` pass unchanged. Responses are flushed as written (SSE). WebSocket
  upgrades are tunnelled with the client's headers (cookies, `Origin`, subprotocols).
- No route: 404 `{"detail":"Not Found (proxy server - no route matches /x)","proxy":true}`. Upstream cannot be dialled:
  502 `Proxy error: upstream unavailable`. Other upstream failures, including no response headers within 300 s: 500
  `Proxy error: internal error`.
- While nothing owns `/`, `GET /healthz` and `GET /routes` answer on the public port without a token and list the route
  targets.

## Control API

Mounted only on the launcher's loopback control listener, not on the public port. Nothing in the app calls it today.

    POST   /api/routes {"prefix":"/pkg","port":N}  -> {"prefix":"/pkg","target":"http://127.0.0.1:N"}
    DELETE /api/routes?prefix=/pkg                 -> {"prefix":"/pkg","removed":true}
    GET    /api/routes                             -> {"/pkg":"http://127.0.0.1:N"}

- Every request needs a loopback peer and the `X-TTS-Core-Token` header, else 403. The token is new on each launch; an
  empty configured token refuses everything.
- A POST needs `Content-Type: application/json` (415). Bad JSON, a bad prefix or a port outside 1-65535 is 400, a body
  over 16 KiB 413, an unknown path 404, another method 405. Errors are `{"error":"..."}`.
- Targets are always on `127.0.0.1`, so a caller cannot point a route at another host. The `/` route cannot be changed
  here: Go owns it.
- `GET` lists every route, the mounted `/` as `(in process)`. A POST for an existing prefix replaces its target.
  Removing an unknown prefix returns `"removed":false`.
- A prefix gets a leading `/` and loses trailing ones; spaces, control characters, `? # % \` and empty, `.` or `..`
  segments are refused.

## Not verified

- `--docker` on Windows, and the Windows firewall prompt for a non-loopback bind.
- Docker since Gradio was removed.
- HTTPS in a browser with a trusted certificate.
- WebSocket tunnelling has only been tested with a hand-written handshake and frames.
