import "server-only";
import type Stripe from "stripe";
import { stripe } from "./stripe";
import { db } from "./supabase/admin";

// Guarda o actualiza una suscripción a partir del objeto de Stripe.
// Los datos del alumno viajan en subscription.metadata (los pusimos al crear el Checkout).
export async function upsertSubscription(sub: Stripe.Subscription, accountId: string) {
  const supabase = db();
  const { data: academy } = await supabase
    .from("academies")
    .select("id")
    .eq("stripe_account_id", accountId)
    .maybeSingle();
  if (!academy) return;

  const md = sub.metadata || {};
  const periodEnd = sub.items?.data?.[0]?.current_period_end;
  // Lo que paga este cliente por el plan (sin el cargo por servicio). Si después se cambia el precio
  // del plan, este cliente conserva el suyo.
  let amount: number | null = null;
  if (md.plan_id) {
    const { data: plan } = await supabase.from("plans").select("stripe_product_id").eq("id", md.plan_id).maybeSingle();
    const item = sub.items?.data?.find((i) => {
      const prod = i.price?.product;
      return (typeof prod === "string" ? prod : prod?.id) === plan?.stripe_product_id;
    });
    amount = item?.price?.unit_amount ?? null;
  }
  const row = {
    academy_id: academy.id,
    plan_id: md.plan_id || null,
    student_name: md.student_name || "Alumno",
    email: (md.email || "").toLowerCase(),
    phone: md.phone || null,
    stripe_customer_id: typeof sub.customer === "string" ? sub.customer : sub.customer?.id,
    stripe_subscription_id: sub.id,
    status: sub.status,
    current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
    cancel_at_period_end: !!sub.cancel_at_period_end,
    amount,
    application_fee_percent: sub.application_fee_percent ?? null,
    updated_at: new Date().toISOString(),
  };

  // Si ya existe, no pisamos los datos del alumno con valores vacíos.
  const { data: existing } = await supabase
    .from("subscriptions")
    .select("id")
    .eq("stripe_subscription_id", sub.id)
    .maybeSingle();

  if (existing) {
    await supabase
      .from("subscriptions")
      .update({
        status: row.status,
        current_period_end: row.current_period_end,
        cancel_at_period_end: row.cancel_at_period_end,
        ...(amount !== null ? { amount } : {}),
        application_fee_percent: row.application_fee_percent,
        updated_at: row.updated_at,
      })
      .eq("id", existing.id);
  } else if (sub.status !== "canceled" && sub.status !== "incomplete_expired") {
    // No volvemos a crear clientes que ya se borraron (p. ej. al reiniciar una academia).
    await supabase.from("subscriptions").insert(row);
  }
}

// Usado por la página de "gracias" para no depender solo del webhook.
export async function syncCheckoutSession(sessionId: string, accountId: string) {
  const session = await stripe().checkout.sessions.retrieve(
    sessionId,
    { expand: ["subscription"] },
    { stripeAccount: accountId }
  );
  if (session.subscription && typeof session.subscription !== "string") {
    await upsertSubscription(session.subscription, accountId);
  }
  return session;
}
