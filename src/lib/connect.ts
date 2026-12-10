import { stripe } from "@/lib/stripe";

// Cuenta conectada (Accounts v2): ¿ya puede cobrar con tarjeta?
export async function accountCanCharge(accountId: string): Promise<boolean> {
  const acct = await stripe().v2.core.accounts.retrieve(accountId, { include: ["configuration.merchant"] });
  return acct.configuration?.merchant?.capabilities?.card_payments?.status === "active";
}
