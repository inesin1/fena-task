import type { OrderCurrency } from "@fena/shared";

const moneyFormats = {
  GBP: new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }),
  EUR: new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" }),
};

export function formatMoney(minor: number, currency: OrderCurrency): string {
  return moneyFormats[currency].format(minor / 100);
}

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

export function formatDate(value: string): string {
  return dateFormat.format(new Date(value));
}
