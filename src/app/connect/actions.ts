"use server";
import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin, normalizeUsername, validUsername, newActivationCode } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { stripe } from "@/lib/stripe";
import { slugify, serviceFee, invoiceFeePercent, DEFAULT_PLATFORM_FEE } from "@/lib/format";
import { ensureFeePrice } from "@/lib/fee";

const detail = (id: string, params: Record<string, string> = {}) => {
  const q = new URLSearchParams(params).toString();
  return `/connect/academias/${id}${q ? `?${q}` : ""}`;
};

// Comisión de Connect (% del precio del plan). Vacío = la de siempre; 0 = sin comisión.
function readFeePercent(v: FormDataEntryValue | null): number | null {
  const raw = String(v ?? "").trim().replace(",", ".");
  if (!raw) return DEFAULT_PLATFORM_FEE;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0 || n > 30) return null;
  return Math.round(n * 100) / 100;
}

// Alta de una academia: Connect le da un usuario; la academia crea su contraseña al entrar.
export async function createAcademy(formData: FormData) {
  await requireAdmin();
  const name = String(formData.get("name") || "").trim();
  const description = String(formData.get("description") || "").trim();
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const fail = (msg: string): never => redirect("/connect?error=" + encodeURIComponent(msg));
  if (!name) fail("Escribe el nombre de la academia.");
  const feePct = readFeePercent(formData.get("fee_percent"));
  if (feePct === null) fail("La comisión de Connect debe ser un número entre 0 y 30.");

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
    .insert({ name, slug, description: description || null, contact_email: email || null, platform_fee_percent: feePct })
    .select("id")
    .single();
  if (error || !academy) fail(error?.message || "No se pudo crear la academia.");

  const { error: accErr } = await supabase
    .from("accounts")
    .insert({ username, role: "academy", academy_id: academy!.id, activation_code: newActivationCode() });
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

// Editar un plan. En Stripe un precio no se puede cambiar: si cambia el precio se crea
// un precio nuevo (y su cargo por servicio) para las inscripciones nuevas. Los clientes actuales siguen
// pagando lo que tenían hasta que se den de baja.
export async function updatePlan(formData: FormData) {
  await requireAdmin();
  const academy = await academyById(String(formData.get("academy_id")));
  const back = (params: Record<string, string>): never => redirect(detail(academy.id, params));
  const { data: plan } = await db().from("plans").select("*").eq("id", String(formData.get("id"))).eq("academy_id", academy.id).eq("active", true).maybeSingle();
  if (!plan) back({ error: "Ese plan ya no existe." });
  const name = String(formData.get("name") || "").trim();
  const description = String(formData.get("description") || "").trim();
  const pesos = Number(String(formData.get("amount") || "").replace(",", "."));
  if (!name || !(pesos >= 10)) back({ error: "Pon un nombre y un precio de al menos $10." });
  const amount = Math.round(pesos * 100);
  const interval = plan.interval === "week" ? "week" : "month"; // la frecuencia no cambia al editar
  const account = academy.stripe_account_id as string | null;
  if (!account) back({ error: "La academia no tiene cuenta de Stripe." });
  const opts = { stripeAccount: account! };
  const priceChanged = amount !== plan.amount;
  const changes: Record<string, unknown> = { name, description: description || null };
  try {
    if (plan.stripe_product_id)
      await stripe().products.update(plan.stripe_product_id, { name, description: description || "" }, opts);
    if (priceChanged) {
      const price = await stripe().prices.create(
        { product: plan.stripe_product_id, currency: "mxn", unit_amount: amount, recurring: { interval } },
        opts
      );
      const fee = await stripe().prices.create(
        { currency: "mxn", unit_amount: serviceFee(amount), recurring: { interval }, product_data: { name: "Cargo por servicio" } },
        opts
      );
      // Los precios viejos se archivan: ya no se ofrecen, pero siguen cobrándose a quien ya los tiene.
      for (const old of [plan.stripe_price_id, plan.stripe_fee_price_id].filter(Boolean))
        await stripe().prices.update(old, { active: false }, opts).catch((e) => console.error(e));
      Object.assign(changes, { amount, stripe_price_id: price.id, stripe_fee_price_id: fee.id });
    }
  } catch (e) {
    console.error("updatePlan", e);
    back({ error: "Stripe no pudo guardar el cambio: " + (e instanceof Error ? e.message : "error desconocido").slice(0, 200) });
  }
  await db().from("plans").update(changes).eq("id", plan.id);
  revalidatePath(detail(academy.id));
  back({
    ok: priceChanged
      ? `Plan "${name}" actualizado. Los nuevos inscritos pagan el precio nuevo; quienes ya estaban siguen con su precio anterior.`
      : `Plan "${name}" actualizado.`,
  });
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

// Borra la contraseña y genera un código de activación nuevo: la academia crea otra contraseña al entrar.
export async function resetPassword(formData: FormData) {
  await requireAdmin();
  const academy = await academyById(String(formData.get("academy_id")));
  await db()
    .from("accounts")
    .update({ password_hash: null, password_set_at: null, activation_code: newActivationCode(), activation_attempts: 0 })
    .eq("academy_id", academy.id)
    .eq("role", "academy");
  redirect(detail(academy.id, { ok: "Contraseña restablecida. Mándale a la academia su nuevo código de activación." }));
}

// Código de activación nuevo (por si se perdió o se bloqueó por intentos fallidos).
export async function regenerateCode(formData: FormData) {
  await requireAdmin();
  const academy = await academyById(String(formData.get("academy_id")));
  await db()
    .from("accounts")
    .update({ activation_code: newActivationCode(), activation_attempts: 0 })
    .eq("academy_id", academy.id)
    .eq("role", "academy")
    .is("password_hash", null);
  redirect(detail(academy.id, { ok: "Código de activación nuevo generado. El anterior ya no sirve." }));
}

// Editar los datos de la academia. El enlace de inscripción (/a/...) no cambia.
export async function updateAcademy(formData: FormData) {
  await requireAdmin();
  const academy = await academyById(String(formData.get("academy_id")));
  const back = (params: Record<string, string>): never => redirect(detail(academy.id, params));
  const name = String(formData.get("name") || "").trim();
  const description = String(formData.get("description") || "").trim();
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const username = normalizeUsername(formData.get("username"));
  if (!name) back({ error: "La academia necesita un nombre." });
  const feePct = readFeePercent(formData.get("fee_percent"));
  if (feePct === null) back({ error: "La comisión de Connect debe ser un número entre 0 y 30." });
  if (!validUsername(username))
    back({ error: "El usuario solo puede llevar letras minúsculas, números, punto, guion o guion bajo (3 a 40 caracteres)." });
  const supabase = db();
  const { data: taken } = await supabase
    .from("accounts")
    .select("id, academy_id")
    .eq("username", username)
    .maybeSingle();
  if (taken && taken.academy_id !== academy.id) back({ error: `El usuario "${username}" ya existe. Elige otro.` });
  await supabase
    .from("academies")
    .update({ name, description: description || null, contact_email: email || null, platform_fee_percent: feePct })
    .eq("id", academy.id);
  await supabase.from("accounts").update({ username }).eq("academy_id", academy.id).eq("role", "academy");
  revalidatePath("/connect");
  back({ ok: "Datos de la academia guardados." });
}

// Aplica la comisión actual de la academia a los clientes que ya pagan (cambia su suscripción en
// Stripe desde su siguiente cobro). Las inscripciones nuevas ya la llevan siempre.
export async function applyFeeToCurrent(formData: FormData) {
  await requireAdmin();
  const academy = await academyById(String(formData.get("academy_id")));
  if (!academy.stripe_account_id) redirect(detail(academy.id, { error: "La academia no tiene cuenta de Stripe." }));
  const pct = Number(academy.platform_fee_percent ?? 0);
  const supabase = db();
  const { data: subs } = await supabase
    .from("subscriptions")
    .select("id, amount, stripe_subscription_id, plans(amount)")
    .eq("academy_id", academy.id)
    .in("status", ["active", "trialing", "past_due", "unpaid"]);
  let ok = 0;
  let failed = 0;
  for (const s of subs || []) {
    const base = s.amount ?? (s.plans as unknown as { amount: number } | null)?.amount;
    if (!base) continue;
    const invoicePct = invoiceFeePercent(base, pct);
    try {
      await stripe().subscriptions.update(
        s.stripe_subscription_id,
        { application_fee_percent: invoicePct > 0 ? invoicePct : "" },
        { stripeAccount: academy.stripe_account_id }
      );
      await supabase.from("subscriptions").update({ application_fee_percent: invoicePct || null }).eq("id", s.id);
      ok++;
    } catch (e) {
      console.error("applyFeeToCurrent", e);
      failed++;
    }
  }
  revalidatePath(detail(academy.id));
  redirect(detail(academy.id, failed
    ? { error: `Se aplicó a ${ok} clientes, pero ${failed} no se pudieron cambiar en Stripe.` }
    : { ok: `Comisión de ${pct}% aplicada a ${ok} ${ok === 1 ? "cliente actual" : "clientes actuales"} desde su siguiente cobro.` }));
}

// Desactivar: la academia ya no puede entrar y su página no acepta inscripciones nuevas.
// Los clientes que ya pagan siguen con sus cobros normales.
export async function setAcademyActive(formData: FormData) {
  await requireAdmin();
  const academy = await academyById(String(formData.get("academy_id")));
  const active = formData.get("active") === "1";
  await db().from("academies").update({ active }).eq("id", academy.id);
  revalidatePath("/connect");
  redirect(detail(academy.id, {
    ok: active
      ? "Academia activada de nuevo. Ya puede entrar y recibir inscripciones."
      : "Academia desactivada. Ya no puede entrar ni recibir inscripciones nuevas; sus clientes actuales siguen pagando.",
  }));
}

// Borrar: solo si ya no tiene clientes con cobros activos (para no dejar cobros sin dueño en Connect).
export async function deleteAcademy(formData: FormData) {
  await requireAdmin();
  const academy = await academyById(String(formData.get("academy_id")));
  if (String(formData.get("confirm_name") || "").trim() !== academy.name)
    redirect(detail(academy.id, { error: "Para borrar, escribe el nombre de la academia exactamente igual." }));
  const supabase = db();
  const { count } = await supabase
    .from("subscriptions")
    .select("id", { count: "exact", head: true })
    .eq("academy_id", academy.id)
    .in("status", ["active", "trialing", "past_due", "unpaid", "incomplete"]);
  if (count)
    redirect(detail(academy.id, {
      error: `No se puede borrar: tiene ${count} ${count === 1 ? "cliente con cobro activo" : "clientes con cobros activos"}. Desactívala, o primero borra sus clientes.`,
    }));
  await supabase.from("academies").delete().eq("id", academy.id); // borra también su usuario, planes y lista de clientes
  revalidatePath("/connect");
  redirect("/connect?ok=" + encodeURIComponent(`${academy.name} se borró de Connect. Su cuenta de Stripe sigue existiendo en Stripe.`));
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
