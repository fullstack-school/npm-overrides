import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import type { Express } from "express";
import { pino } from "pino";
import request from "supertest";
import { createApp } from "../src/app.ts";

let app: Express;

beforeEach(() => {
  app = createApp(pino({ level: "silent" }));
});

async function createOrder(customer: string, sku = "book") {
  const res = await request(app)
    .post("/orders")
    .send({ customer, items: [{ sku, quantity: 2, unitPriceCents: 1250 }] })
    .expect(201);
  return res.body;
}

describe("POST /orders", () => {
  test("creates a pending order with its total", async () => {
    const order = await createOrder("ada");
    assert.equal(order.customer, "ada");
    assert.equal(order.status, "pending");
    assert.equal(order.totalCents, 2500);
  });

  test("accepts items with only a sku and quantity", async () => {
    const res = await request(app)
      .post("/orders")
      .send({ customer: "ada", items: [{ sku: "book", quantity: 1 }] })
      .expect(201);
    assert.equal(res.body.totalCents, 0);
  });

  const item = { sku: "book", quantity: 1 };
  const invalid: [string, object][] = [
    ["missing customer", { items: [item] }],
    ["blank customer", { customer: "  ", items: [item] }],
    ["no items", { customer: "ada", items: [] }],
    ["missing sku", { customer: "ada", items: [{ quantity: 1 }] }],
    ["missing quantity", { customer: "ada", items: [{ sku: "book" }] }],
    ["zero quantity", { customer: "ada", items: [{ sku: "book", quantity: 0 }] }],
  ];
  for (const [name, body] of invalid) {
    test(`rejects ${name}`, async () => {
      const res = await request(app).post("/orders").send(body).expect(400);
      assert.ok(res.body.issues.length > 0);
    });
  }

  test("rejects malformed JSON", async () => {
    await request(app).post("/orders").type("json").send("{").expect(400);
  });
});

describe("GET /orders", () => {
  test("lists all orders", async () => {
    const ada = await createOrder("ada");
    const bob = await createOrder("bob");
    const res = await request(app).get("/orders").expect(200);
    assert.deepEqual(res.body, [ada, bob]);
  });

  test("filters by status", async () => {
    const ada = await createOrder("ada");
    await createOrder("bob");
    const paid = await request(app).patch(`/orders/${ada.id}`).send({ status: "paid" }).expect(200);
    const res = await request(app).get("/orders?status=paid").expect(200);
    assert.deepEqual(res.body, [paid.body]);
  });

  test("filters by nested filter[customer]", async () => {
    const ada = await createOrder("ada");
    await createOrder("bob");
    const res = await request(app).get("/orders?filter[customer]=ada").expect(200);
    assert.deepEqual(res.body, [ada]);
  });

  test("combines nested filters", async () => {
    await createOrder("ada", "book");
    const pen = await createOrder("ada", "pen");
    await createOrder("bob", "pen");
    const res = await request(app).get("/orders?filter[customer]=ada&filter[sku]=pen").expect(200);
    assert.deepEqual(res.body, [pen]);
  });

  test("rejects unknown statuses and filters", async () => {
    await request(app).get("/orders?status=nope").expect(400);
    await request(app).get("/orders?filter[nope]=x").expect(400);
  });
});

describe("GET /orders/:id", () => {
  test("returns the order", async () => {
    const order = await createOrder("ada");
    const res = await request(app).get(`/orders/${order.id}`).expect(200);
    assert.deepEqual(res.body, order);
  });

  test("returns 404 when missing", async () => {
    await request(app).get("/orders/missing").expect(404);
  });
});

describe("PATCH /orders/:id", () => {
  test("changes the status", async () => {
    const order = await createOrder("ada");
    await request(app).patch(`/orders/${order.id}`).send({ status: "shipped" }).expect(200);
    const res = await request(app).get(`/orders/${order.id}`).expect(200);
    assert.deepEqual(res.body, { ...order, status: "shipped" });
  });

  test("rejects an unknown status", async () => {
    const order = await createOrder("ada");
    await request(app).patch(`/orders/${order.id}`).send({ status: "nope" }).expect(400);
  });

  test("returns 404 when missing", async () => {
    await request(app).patch("/orders/missing").send({ status: "paid" }).expect(404);
  });
});
