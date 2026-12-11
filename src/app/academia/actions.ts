"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAcademy } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { stripe } from "@/lib/stripe";

export async function cancelSubscription(formData: FormData) {
  const { academy } = await requireAcademy();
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
