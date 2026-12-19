// Test-only. The production build tells browsers to upgrade every request to HTTPS, which the
// local server cannot answer. Chromium exempts localhost; WebKit does not and blocks the scripts.
// This forwards to the local server and drops those two headers so other engines can load the app.
import http from "node:http";

const upstreamPort = Number(process.env.E2E_APP_PORT ?? 3020);
const port = Number(process.env.E2E_PROXY_PORT ?? 3021);

http.createServer((request, response) => {
  const upstream = http.request(
    { host: "localhost", port: upstreamPort, path: request.url, method: request.method, headers: request.headers },
    reply => {
      const headers = { ...reply.headers };
      delete headers["content-security-policy"];
      delete headers["strict-transport-security"];
      response.writeHead(reply.statusCode ?? 502, headers);
      reply.pipe(response);
    },
  );
  upstream.on("error", () => {
    if (!response.headersSent) response.writeHead(502);
    response.end();
  });
  request.pipe(upstream);
}).listen(port);
