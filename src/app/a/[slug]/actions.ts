"use server";
import { redirect } from "next/navigation";
import { db } from "@/lib/supabase/admin";
import { stripe, siteUrl } from "@/lib/stripe";
import { ensureFeePrice } from "@/lib/fee";
import { invoiceFeePercent } from "@/lib/format";

export async function startCheckout(formData: FormData) {
  const slug = String(formData.get("slug") || "");
  const back = (msg: string) => redirect(`/a/${slug}?error=${encodeURIComponent(msg)}`);
  const name = String(formData.get("student_name") || "").trim();
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const phone = String(formData.get("phone") || "").trim();
  const planId = String(formData.get("plan_id") || "");
  if (!name || !email || !planId) back("Completa tu nombre, tu correo y elige un plan.");

  const supabase = db();
  const { data: academy } = await supabase.from("academies").select("*").eq("slug", slug).maybeSingle();
  if (!academy?.stripe_account_id || !academy.charges_enabled || !academy.active) back("Esta academia no está recibiendo inscripciones por ahora.");
  const { data: plan } = await supabase.from("plans").select("*").eq("id", planId).eq("academy_id", academy!.id).eq("active", true).maybeSingle();
  if (!plan?.stripe_price_id) back("Ese plan ya no está disponible.");

  const feePrice = await ensureFeePrice(plan!, academy!.stripe_account_id);
  const metadata = { academy_id: academy!.id, plan_id: plan!.id, student_name: name, email, phone };
  // Comisión de Connect: el % de la academia sobre el precio del plan (ver invoiceFeePercent).
  const feePercent = invoiceFeePercent(plan!.amount, Number(academy!.platform_fee_percent ?? 0));
  const session = await stripe().checkout.sessions.create(
    {
      mode: "subscription",
      line_items: [
        { price: plan!.stripe_price_id, quantity: 1 },
        { price: feePrice, quantity: 1 },
      ],
      customer_email: email,
      metadata,
      subscription_data: { metadata, ...(feePercent > 0 ? { application_fee_percent: feePercent } : {}) },
      locale: "es-419",
      success_url: `${siteUrl()}/a/${slug}/gracias?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${siteUrl()}/a/${slug}`,
    },
    { stripeAccount: academy!.stripe_account_id }
  );
  redirect(session.url!);
}
