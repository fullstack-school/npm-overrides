import { randomUUID } from "node:crypto";
import { orderTotalCents } from "@orders/pricing";
import { z } from "zod";

const statusSchema = z.enum(["pending", "paid", "shipped", "cancelled"]);

export const createOrderSchema = z.object({
  customer: z.string().trim().min(1),
  items: z
    .array(
      z.object({
        sku: z.string().trim().min(1),
        quantity: z.int().positive().max(1_000_000),
        unitPriceCents: z.int().nonnegative().max(100_000_000).default(0),
      }),
    )
    .min(1),
});

export const updateOrderSchema = z.strictObject({ status: statusSchema });

// Strict, so a misspelled filter is an error rather than an unfiltered list.
export const listOrdersSchema = z.strictObject({
  status: statusSchema.optional(),
  filter: z
    .strictObject({
      customer: z.string().optional(),
      status: statusSchema.optional(),
      sku: z.string().optional(),
    })
    .default({}),
});

type OrderStatus = z.infer<typeof statusSchema>;
type CreateOrder = z.infer<typeof createOrderSchema>;
type ListOrders = z.infer<typeof listOrdersSchema>;

export interface Order extends CreateOrder {
  id: string;
  status: OrderStatus;
  totalCents: number;
  createdAt: string;
}

export class OrderStore {
  readonly #orders = new Map<string, Order>();

  create(input: CreateOrder): Order {
    const order: Order = {
      id: randomUUID(),
      ...input,
      status: "pending",
      totalCents: orderTotalCents(input.items),
      createdAt: new Date().toISOString(),
    };
    this.#orders.set(order.id, order);
    return order;
  }

  get(id: string): Order | undefined {
    return this.#orders.get(id);
  }

  list({ status, filter }: ListOrders): Order[] {
    const customer = filter.customer?.toLowerCase();
    return [...this.#orders.values()].filter(
      (order) =>
        (status === undefined || order.status === status) &&
        (filter.status === undefined || order.status === filter.status) &&
        (customer === undefined || order.customer.toLowerCase() === customer) &&
        (filter.sku === undefined || order.items.some((item) => item.sku === filter.sku)),
    );
  }

  setStatus(id: string, status: OrderStatus): Order | undefined {
    const order = this.#orders.get(id);
    if (!order) return undefined;
    const updated = { ...order, status };
    this.#orders.set(id, updated);
    return updated;
  }
}
