import express, { type ErrorRequestHandler, type Express } from "express";
import type { Logger } from "pino";
import { ZodError } from "zod";
import { createOrderSchema, listOrdersSchema, OrderStore, updateOrderSchema } from "./orders.ts";

export function createApp(logger: Logger, store = new OrderStore()): Express {
  const app = express();
  app.disable("x-powered-by");
  // Express 4's default, set explicitly because filter[customer]=ada depends on it.
  app.set("query parser", "extended");

  app.use((req, res, next) => {
    const start = performance.now();
    res.on("finish", () => {
      logger.info(
        {
          method: req.method,
          path: req.path,
          status: res.statusCode,
          durationMs: Math.round(performance.now() - start),
        },
        "request",
      );
    });
    next();
  });
  app.use(express.json());

  app.post("/orders", (req, res) => {
    const order = store.create(createOrderSchema.parse(req.body));
    res.status(201).location(`/orders/${order.id}`).json(order);
  });

  app.get("/orders", (req, res) => {
    res.json(store.list(listOrdersSchema.parse(req.query)));
  });

  app.get("/orders/:id", (req, res) => {
    const order = store.get(req.params.id);
    if (!order) {
      res.status(404).json({ error: "Order not found" });
      return;
    }
    res.json(order);
  });

  app.patch("/orders/:id", (req, res) => {
    const { status } = updateOrderSchema.parse(req.body);
    const order = store.setStatus(req.params.id, status);
    if (!order) {
      res.status(404).json({ error: "Order not found" });
      return;
    }
    res.json(order);
  });

  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  const handleError: ErrorRequestHandler = (err, _req, res, next) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    if (err instanceof ZodError) {
      res.status(400).json({
        error: "Validation failed",
        issues: err.issues.map(({ path, message }) => ({ path: path.join("."), message })),
      });
      return;
    }
    // Client errors raised by Express itself, e.g. malformed or oversized JSON.
    if (err instanceof Error && "status" in err) {
      const { status } = err;
      if (typeof status === "number" && status >= 400 && status < 500) {
        res.status(status).json({ error: err.message });
        return;
      }
    }
    logger.error({ err }, "unhandled error");
    res.status(500).json({ error: "Internal server error" });
  };
  app.use(handleError);

  return app;
}
