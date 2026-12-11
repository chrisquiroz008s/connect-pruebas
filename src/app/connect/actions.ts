"use server";
import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin, normalizeUsername, validUsername } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { stripe } from "@/lib/stripe";
import { slugify } from "@/lib/format";
import { ensureFeePrice } from "@/lib/fee";

const detail = (id: string, params: Record<string, string> = {}) => {
  const q = new URLSearchParams(params).toString();
  return `/connect/academias/${id}${q ? `?${q}` : ""}`;
};

// Alta de una academia: Connect le da un usuario; la academia crea su contraseña al entrar.
export async function createAcademy(formData: FormData) {
  await requireAdmin();
  const name = String(formData.get("name") || "").trim();
  const description = String(formData.get("description") || "").trim();
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const fail = (msg: string): never => redirect("/connect?error=" + encodeURIComponent(msg));
  if (!name) fail("Escribe el nombre de la academia.");

  const supabase = db();
  const base = slugify(name);
  let username = normalizeUsername(formData.get("username"));
  if (username && !validUsername(username))
    fail("El usuario solo puede llevar letras minúsculas, números, punto, guion o guion bajo (3 a 40 caracteres).");
  if (!username) username = `${base.replace(/-/g, "").slice(0, 30) || "academia"}${randomInt(1000, 10000)}`;
  const { data: takenUser } = await supabase.from("accounts").select("id").eq("username", username).maybeSingle();
  if (takenUser) fail(`El usuario "${username}" ya existe. Elige otro.`);

  let slug = base;
  const { data: takenSlug } = await supabase.from("academies").select("id").eq("slug", slug).maybeSingle();
  if (takenSlug) slug = `${slug}-${randomInt(100, 1000)}`;

  const { data: academy, error } = await supabase
    .from("academies")
    .insert({ name, slug, description: description || null, contact_email: email || null })
    .select("id")
    .single();
  if (error || !academy) fail(error?.message || "No se pudo crear la academia.");

  const { error: accErr } = await supabase.from("accounts").insert({ username, role: "academy", academy_id: academy!.id });
  if (accErr) {
    await supabase.from("academies").delete().eq("id", academy!.id);
    fail(accErr.message);
  }
  revalidatePath("/connect");
  redirect(detail(academy!.id, { nuevo: "1" }));
}

async function academyById(id: string) {
  const { data } = await db().from("academies").select("*").eq("id", id).maybeSingle();
  if (!data) redirect("/connect");
  return data;
}

export async function createPlan(formData: FormData) {
  await requireAdmin();
  const academy = await academyById(String(formData.get("academy_id")));
  const back = (params: Record<string, string>): never => redirect(detail(academy.id, params));
  if (!academy.stripe_account_id || !academy.charges_enabled)
    back({ error: "Esta academia todavía no termina su registro en Stripe. Los planes se crean cuando ya puede cobrar." });
  const name = String(formData.get("name") || "").trim();
  const description = String(formData.get("description") || "").trim();
  const pesos = Number(String(formData.get("amount") || "").replace(",", "."));
  const interval = formData.get("interval") === "week" ? "week" : "month";
  if (!name || !(pesos >= 10)) back({ error: "Pon un nombre y un precio de al menos $10." });
  const amount = Math.round(pesos * 100);

  const opts = { stripeAccount: academy.stripe_account_id as string };
  try {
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
  } catch (e) {
    console.error("createPlan", e);
    back({ error: "Stripe no pudo crear el plan: " + (e instanceof Error ? e.message : "error desconocido").slice(0, 200) });
  }
  revalidatePath(detail(academy.id));
  back({ ok: `Plan "${name}" creado.` });
}

export async function archivePlan(formData: FormData) {
  await requireAdmin();
  const academy = await academyById(String(formData.get("academy_id")));
  const { data: plan } = await db().from("plans").select("*").eq("id", String(formData.get("id"))).eq("academy_id", academy.id).maybeSingle();
  if (!plan) redirect(detail(academy.id));
  if (academy.stripe_account_id)
    for (const priceId of [plan.stripe_price_id, plan.stripe_fee_price_id].filter(Boolean))
      try {
        await stripe().prices.update(priceId, { active: false }, { stripeAccount: academy.stripe_account_id });
      } catch (e) {
        console.error(e);
      }
  await db().from("plans").update({ active: false }).eq("id", plan.id);
  revalidatePath(detail(academy.id));
  redirect(detail(academy.id, { ok: `Plan "${plan.name}" quitado. Quien ya lo tiene lo sigue pagando.` }));
}

// Borra la contraseña: la academia crea una nueva la próxima vez que entre con su usuario.
export async function resetPassword(formData: FormData) {
  await requireAdmin();
  const academy = await academyById(String(formData.get("academy_id")));
  await db().from("accounts").update({ password_hash: null, password_set_at: null }).eq("academy_id", academy.id).eq("role", "academy");
  redirect(detail(academy.id, { ok: "Contraseña restablecida. La academia creará una nueva al entrar con su usuario." }));
}

// Da de baja a todos los clientes de la academia (cancela en Stripe) y los borra de la lista.
export async function removeClients(formData: FormData) {
  await requireAdmin();
  const academy = await academyById(String(formData.get("academy_id")));
  const supabase = db();
  const { data: subs } = await supabase.from("subscriptions").select("id, status, stripe_subscription_id").eq("academy_id", academy.id);
  let failed = 0;
  for (const s of subs || []) {
    if (s.status !== "canceled" && s.status !== "incomplete_expired" && academy.stripe_account_id) {
      try {
        await stripe().subscriptions.cancel(s.stripe_subscription_id, {}, { stripeAccount: academy.stripe_account_id });
      } catch (e) {
        const code = (e as { code?: string }).code;
        if (code !== "resource_missing") {
          console.error(e);
          failed++;
          continue;
        }
      }
    }
    await supabase.from("subscriptions").delete().eq("id", s.id);
  }
  revalidatePath(detail(academy.id));
  redirect(detail(academy.id, failed
    ? { error: `No se pudieron cancelar ${failed} suscripciones en Stripe; siguen en la lista.` }
    : { ok: "Listo: la academia quedó sin clientes y sus cobros se cancelaron en Stripe." }));
}
