export interface PricedItem {
  quantity: number;
  /** Integer cents, so totals never accumulate floating-point error. */
  unitPriceCents: number;
}

export function orderTotalCents(items: readonly PricedItem[]): number {
  return items.reduce((total, item) => total + item.quantity * item.unitPriceCents, 0);
}
