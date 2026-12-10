"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { currentUser } from "@/lib/supabase/server";
import { db } from "@/lib/supabase/admin";
import { stripe, siteUrl } from "@/lib/stripe";

async function mySub(formData: FormData) {
  const user = await currentUser();
  if (!user?.email) redirect("/entrar?next=/mi-cuenta");
  const { data: sub } = await db()
    .from("subscriptions")
    .select("*, academies(stripe_account_id)")
    .eq("id", String(formData.get("id")))
    .ilike("email", user.email)
    .maybeSingle();
  if (!sub) redirect("/mi-cuenta");
  const account = (sub.academies as { stripe_account_id: string }).stripe_account_id;
  return { sub, account };
}

export async function openPortal(formData: FormData) {
  const { sub, account } = await mySub(formData);
  const opts = { stripeAccount: account };
  const params = { customer: sub.stripe_customer_id as string, return_url: `${siteUrl()}/mi-cuenta`, locale: "es-419" as const };
  let url: string;
  try {
    url = (await stripe().billingPortal.sessions.create(params, opts)).url;
  } catch {
    // La cuenta de la academia aún no tiene portal configurado: creamos uno básico.
    const config = await stripe().billingPortal.configurations.create(
      {
        features: {
          payment_method_update: { enabled: true },
          invoice_history: { enabled: true },
          subscription_cancel: { enabled: true, mode: "at_period_end" },
        },
      },
      opts
    );
    url = (await stripe().billingPortal.sessions.create({ ...params, configuration: config.id }, opts)).url;
  }
  redirect(url);
}

export async function cancelAtPeriodEnd(formData: FormData) {
  const { sub, account } = await mySub(formData);
  await stripe().subscriptions.update(sub.stripe_subscription_id, { cancel_at_period_end: true }, { stripeAccount: account });
  await db().from("subscriptions").update({ cancel_at_period_end: true, updated_at: new Date().toISOString() }).eq("id", sub.id);
  revalidatePath("/mi-cuenta");
  redirect("/mi-cuenta?ok=" + encodeURIComponent("Listo. Tu plan sigue activo hasta el final del periodo y ya no se volverá a cobrar."));
}
