import type Stripe from "stripe";
import { stripe } from "@/lib/stripe";
import { upsertSubscription } from "@/lib/sync";
import { accountCanCharge } from "@/lib/connect";
import { db } from "@/lib/supabase/admin";

// Webhook de Connect: recibe eventos de las cuentas de Stripe de las academias.
export async function POST(req: Request) {
  const body = await req.text();
  const sig = req.headers.get("stripe-signature");
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!sig || !secret) return new Response("Falta firma o STRIPE_WEBHOOK_SECRET", { status: 400 });

  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(body, sig, secret);
  } catch (err) {
    return new Response(`Firma inválida: ${(err as Error).message}`, { status: 400 });
  }

  const account = event.account;
  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (account && typeof session.subscription === "string") {
          const sub = await stripe().subscriptions.retrieve(session.subscription, {}, { stripeAccount: account });
          await upsertSubscription(sub, account);
        }
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        if (account) await upsertSubscription(event.data.object as Stripe.Subscription, account);
        break;
      }
      case "account.updated": {
        const acct = event.data.object as Stripe.Account;
        const ok = await accountCanCharge(acct.id);
        await db().from("academies").update({ charges_enabled: ok }).eq("stripe_account_id", acct.id);
        break;
      }
    }
  } catch (err) {
    console.error("Error procesando webhook", event.type, err);
    return new Response("Error interno", { status: 500 });
  }
  return Response.json({ received: true });
}
