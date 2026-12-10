import { stripe } from "@/lib/stripe";
import { db } from "@/lib/supabase/admin";
import { serviceFee } from "@/lib/format";

type Plan = { id: string; amount: number; interval: string; stripe_fee_price_id?: string | null };

// Precio recurrente "Cargo por servicio" en la cuenta de la academia, del mismo periodo que el plan.
export async function ensureFeePrice(plan: Plan, stripeAccount: string): Promise<string> {
  if (plan.stripe_fee_price_id) return plan.stripe_fee_price_id;
  const price = await stripe().prices.create(
    {
      currency: "mxn",
      unit_amount: serviceFee(plan.amount),
      recurring: { interval: plan.interval === "week" ? "week" : "month" },
      product_data: { name: "Cargo por servicio" },
    },
    { stripeAccount }
  );
  await db().from("plans").update({ stripe_fee_price_id: price.id }).eq("id", plan.id);
  return price.id;
}
