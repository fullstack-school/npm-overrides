import { pino } from "pino";
import { createApp } from "./app.ts";

const logger = pino({ level: process.env.LOG_LEVEL ?? "info" });
const port = Number(process.env.PORT ?? 3000);

const server = createApp(logger).listen(port, () => {
  logger.info({ port }, "listening");
});

server.on("error", (err) => {
  logger.fatal({ err }, "server error");
  process.exitCode = 1;
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => server.close());
}
