"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/supabase/server";
import { db } from "@/lib/supabase/admin";
import { stripe } from "@/lib/stripe";
import { slugify } from "@/lib/format";
import { ensureFeePrice } from "@/lib/fee";

async function myAcademy() {
  const user = await currentUser();
  if (!user) redirect("/entrar?next=/academia");
  const { data } = await db().from("academies").select("*").eq("owner_id", user.id).maybeSingle();
  return { user, academy: data };
}

export async function createAcademy(formData: FormData) {
  const { user, academy } = await myAcademy();
  if (academy) redirect("/academia");
  const name = String(formData.get("name") || "").trim();
  if (!name) redirect("/academia?error=" + encodeURIComponent("Escribe el nombre de tu academia."));
  const supabase = db();
  let slug = slugify(name);
  const { data: taken } = await supabase.from("academies").select("id").eq("slug", slug).maybeSingle();
  if (taken) slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`;
  const { error } = await supabase.from("academies").insert({
    owner_id: user.id,
    name,
    slug,
    description: String(formData.get("description") || "").trim() || null,
  });
  if (error) redirect("/academia?error=" + encodeURIComponent(error.message));
  revalidatePath("/academia");
  redirect("/academia");
}

export async function createPlan(formData: FormData) {
  const { academy } = await myAcademy();
  if (!academy?.stripe_account_id || !academy.charges_enabled)
    redirect("/academia?error=" + encodeURIComponent("Primero conecta tus pagos con Stripe."));
  const name = String(formData.get("name") || "").trim();
  const description = String(formData.get("description") || "").trim();
  const pesos = Number(String(formData.get("amount") || "").replace(",", "."));
  const interval = formData.get("interval") === "week" ? "week" : "month";
  if (!name || !(pesos >= 10)) redirect("/academia?error=" + encodeURIComponent("Pon un nombre y un precio de al menos $10."));
  const amount = Math.round(pesos * 100);

  const opts = { stripeAccount: academy.stripe_account_id as string };
  const product = await stripe().products.create({ name, description: description || undefined }, opts);
  const price = await stripe().prices.create(
    { product: product.id, currency: "mxn", unit_amount: amount, recurring: { interval } },
    opts
  );
  const { data: created } = await db().from("plans").insert({
    academy_id: academy.id,
    name,
    description: description || null,
    amount,
    interval,
    stripe_product_id: product.id,
    stripe_price_id: price.id,
  }).select("*").single();
  if (created) await ensureFeePrice(created, academy.stripe_account_id);
  revalidatePath("/academia");
  redirect("/academia?ok=" + encodeURIComponent("Plan creado."));
}

export async function archivePlan(formData: FormData) {
  const { academy } = await myAcademy();
  if (!academy) redirect("/academia");
  const id = String(formData.get("id"));
  const { data: plan } = await db().from("plans").select("*").eq("id", id).eq("academy_id", academy.id).maybeSingle();
  if (!plan) redirect("/academia");
  if (academy.stripe_account_id)
    for (const priceId of [plan.stripe_price_id, plan.stripe_fee_price_id].filter(Boolean))
      await stripe().prices.update(priceId, { active: false }, { stripeAccount: academy.stripe_account_id });
  await db().from("plans").update({ active: false }).eq("id", plan.id);
  revalidatePath("/academia");
}

export async function cancelSubscription(formData: FormData) {
  const { academy } = await myAcademy();
  if (!academy) redirect("/academia");
  const id = String(formData.get("id"));
  const { data: sub } = await db().from("subscriptions").select("*").eq("id", id).eq("academy_id", academy.id).maybeSingle();
  if (!sub) redirect("/academia");
  try {
    await stripe().subscriptions.cancel(sub.stripe_subscription_id, {}, { stripeAccount: academy.stripe_account_id });
  } catch (e) {
    console.error(e);
  }
  await db().from("subscriptions").update({ status: "canceled", updated_at: new Date().toISOString() }).eq("id", sub.id);
  revalidatePath("/academia");
  redirect("/academia?ok=" + encodeURIComponent(`${sub.student_name} quedó dado de baja. Sus cobros se detuvieron.`));
}
