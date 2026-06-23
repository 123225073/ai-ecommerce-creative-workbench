import { ApiApp } from "./app";

const port = Number(process.env.API_PORT ?? 3100);
const host = process.env.API_HOST ?? "127.0.0.1";

const app = new ApiApp();
const server = app.createServer();

server.listen(port, host, () => {
  console.log(`API server listening on http://${host}:${port}/api/v1/health`);
});

