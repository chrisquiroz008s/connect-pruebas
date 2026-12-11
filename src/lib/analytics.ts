import "server-only";
import type Stripe from "stripe";
import { stripe } from "./stripe";
import { db } from "./supabase/admin";
import { planFromTotal, totalWithFee, cutFromInvoicePercent } from "./format";

// Análisis by Connect: métricas de los clientes de una academia.
// Junta las suscripciones guardadas en la base con los cobros reales de Stripe (facturas de la cuenta
// conectada). Si Stripe no responde, los ingresos se estiman con el precio de cada cliente.

const TZ = "America/Hermosillo"; // Sonora: UTC-7 todo el año
const DAY = 86_400_000;
const MONTHS = 12;

const monthKeyFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit" });
export const monthKey = (d: Date | number) => monthKeyFmt.format(d).slice(0, 7); // "2026-12"
const monthNames = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const monthLong = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

// Último instante del mes (hora de Sonora) en milisegundos.
function monthEnd(key: string) {
  const [y, m] = key.split("-").map(Number);
  return Date.UTC(y, m, 1, 7) - 1; // día 1 del mes siguiente a las 00:00 en UTC-7
}
function lastMonths(n: number, now: Date) {
  const [y, m] = monthKey(now).split("-").map(Number);
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 15));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}
export const monthLabel = (key: string, long = false) => {
  const [y, m] = key.split("-").map(Number);
  return long ? `${monthLong[m - 1]} ${y}` : `${monthNames[m - 1]} ${String(y).slice(2)}`;
};

type PlanRef = { name: string; amount: number; interval: string } | null;
export type SubRow = {
  id: string;
  plan_id: string | null;
  student_name: string;
  email: string;
  phone: string | null;
  stripe_subscription_id: string;
  status: string;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  amount: number | null;
  application_fee_percent: number | null;
  created_at: string;
  updated_at: string;
  plans: PlanRef;
};

export type MonthRow = {
  key: string;
  label: string;
  altas: number;
  bajas: number;
  activos: number; // al cierre del mes
  cobros: number; // cobros pagados
  cobrado: number; // lo que pagaron los clientes (plan + cargo por servicio)
  bruto: number; // precio de los planes cobrados
  comision: number; // parte de Connect
  neto: number; // lo que le queda a la academia
  fallidos: number;
};

export type ClientRow = {
  nombre: string;
  email: string;
  telefono: string;
  plan: string;
  frecuencia: string;
  precio: number;
  mensualNeto: number; // lo que deja al mes, ya sin la comisión
  estado: string;
  alta: Date;
  baja: Date | null;
  meses: number; // antigüedad
  proximoCobro: Date | null;
  cobros: number;
  totalNeto: number;
  riesgo: string | null;
};

export type ChargeRow = {
  fecha: Date;
  cliente: string;
  email: string;
  plan: string;
  estado: "Pagado" | "Fallido" | "Pendiente";
  intentos: number;
  total: number;
  cargoServicio: number;
  bruto: number;
  comision: number;
  neto: number;
};

export type PlanStat = { name: string; interval: string; clientes: number; mrr: number; share: number; neto12: number };

export type Analytics = {
  source: "stripe" | "estimado";
  generatedAt: Date;
  months: MonthRow[];
  kpis: {
    activos: number;
    activosHace30: number;
    mrr: number;
    netoMes: number;
    netoMesAnterior: number;
    neto12: number;
    ticket: number; // promedio mensual por cliente activo
    churn30: number | null; // % de bajas en 30 días
    retencion90: number | null; // % que duró 3 meses o más
    antiguedad: number; // meses promedio de los activos
    fallidos30: number;
    porCobrar: number; // dinero en cobros fallidos/pendientes
    enRiesgo: number;
    valorCliente: number; // lo que deja un cliente en promedio (histórico)
    semanal: number;
    pendientes: number;
    mensual: number;
  };
  plans: PlanStat[];
  tenure: { label: string; n: number }[];
  clients: ClientRow[];
  charges: ChargeRow[];
  atRisk: ClientRow[];
};

const isActive = (s: string) => s === "active" || s === "trialing";
const isPending = (s: string) => s === "past_due" || s === "unpaid" || s === "incomplete";

function monthlyNet(amount: number, interval: string, invoicePct: number | null) {
  const a = amount - cutFromInvoicePercent(amount, invoicePct);
  return interval === "week" ? (a * 52) / 12 : a;
}

async function fromStripe(accountId: string, since: number) {
  const opts = { stripeAccount: accountId };
  const invoices: Stripe.Invoice[] = [];
  const subs = new Map<string, Stripe.Subscription>();
  for await (const inv of stripe().invoices.list({ created: { gte: Math.floor(since / 1000) }, limit: 100 }, opts)) {
    invoices.push(inv);
    if (invoices.length >= 3000) break;
  }
  for await (const s of stripe().subscriptions.list({ status: "all", limit: 100 }, opts)) {
    subs.set(s.id, s);
    if (subs.size >= 3000) break;
  }
  return { invoices, subs };
}

export async function getAnalytics(academy: { id: string; stripe_account_id: string | null }): Promise<Analytics> {
  const now = new Date();
  const since = monthEnd(lastMonths(MONTHS, now)[0]) - 40 * DAY; // un poco antes del primer mes

  const { data } = await db()
    .from("subscriptions")
    .select("id, plan_id, student_name, email, phone, stripe_subscription_id, status, current_period_end, cancel_at_period_end, amount, application_fee_percent, created_at, updated_at, plans(name, amount, interval)")
    .eq("academy_id", academy.id);
  const subs = (data || []) as unknown as SubRow[];

  if (academy.stripe_account_id) {
    try {
      const r = await fromStripe(academy.stripe_account_id, since);
      return computeAnalytics(subs, r.invoices, r.subs, "stripe", now);
    } catch (e) {
      console.error("Análisis: no se pudo leer Stripe", e);
    }
  }
  return computeAnalytics(subs, [], new Map(), "estimado", now);
}

// Cálculo puro (sin red), para poder probarlo con datos de ejemplo.
export function computeAnalytics(
  subs: SubRow[],
  invoices: Stripe.Invoice[],
  stripeSubs: Map<string, Stripe.Subscription>,
  source: Analytics["source"],
  now: Date
): Analytics {
  const keys = lastMonths(MONTHS, now);
  const bySubId = new Map(subs.map((s) => [s.stripe_subscription_id, s]));

  // Fechas de alta y baja de cada cliente.
  const life = subs.map((s) => {
    const ss = stripeSubs.get(s.stripe_subscription_id);
    const start = ss?.start_date ? ss.start_date * 1000 : new Date(s.created_at).getTime();
    let end: number | null = null;
    if (s.status === "canceled" || s.status === "incomplete_expired") {
      const t = ss?.ended_at ?? ss?.canceled_at;
      end = t ? t * 1000 : new Date(s.updated_at).getTime();
    }
    return { s, start, end };
  });
  // Una suscripción que nunca llegó a pagarse (incompleta) no cuenta como cliente.
  const isPendingOnly = (s: SubRow, _t: number) => s.status === "incomplete" || s.status === "incomplete_expired";
  const aliveAt = (t: number) => life.filter((l) => l.start <= t && (l.end === null || l.end > t) && !isPendingOnly(l.s, t)).length;

  // Cobros: solo los de clientes de esta academia que siguen en Connect.
  const charges: ChargeRow[] = [];
  const paidBySub = new Map<string, { n: number; neto: number }>();
  for (const inv of invoices) {
    const subId = inv.parent?.subscription_details?.subscription;
    const id = typeof subId === "string" ? subId : subId?.id;
    const s = id ? bySubId.get(id) : undefined;
    if (!s || inv.total <= 0) continue;
    let estado: ChargeRow["estado"] | null = null;
    if (inv.status === "paid") estado = "Pagado";
    else if (inv.status === "uncollectible" || (inv.status === "open" && inv.attempt_count > 0)) estado = "Fallido";
    else if (inv.status === "open") estado = "Pendiente";
    if (!estado) continue; // borradores y anuladas
    const total = inv.total;
    const bruto = s.amount && totalWithFee(s.amount) === total ? s.amount : planFromTotal(total);
    const comision = Math.round((total * Number(s.application_fee_percent || 0)) / 100);
    const paidAt = inv.status_transitions?.paid_at;
    const row: ChargeRow = {
      fecha: new Date((estado === "Pagado" && paidAt ? paidAt : inv.created) * 1000),
      cliente: s.student_name,
      email: s.email,
      plan: s.plans?.name || "—",
      estado,
      intentos: inv.attempt_count,
      total,
      cargoServicio: total - bruto,
      bruto,
      comision,
      neto: bruto - comision,
    };
    if (monthKey(row.fecha) < keys[0]) continue; // solo los últimos 12 meses
    charges.push(row);
    if (estado === "Pagado") {
      const p = paidBySub.get(s.stripe_subscription_id) || { n: 0, neto: 0 };
      p.n++;
      p.neto += row.neto;
      paidBySub.set(s.stripe_subscription_id, p);
    }
  }
  charges.sort((a, b) => b.fecha.getTime() - a.fecha.getTime());

  // Mes por mes.
  const months: MonthRow[] = keys.map((key) => {
    const end = Math.min(monthEnd(key), now.getTime());
    const inMonth = (t: number | null) => t !== null && monthKey(t) === key;
    const m: MonthRow = {
      key,
      label: monthLabel(key),
      altas: life.filter((l) => !isPendingOnly(l.s, 0) && inMonth(l.start)).length,
      bajas: life.filter((l) => inMonth(l.end)).length,
      activos: aliveAt(end),
      cobros: 0, cobrado: 0, bruto: 0, comision: 0, neto: 0, fallidos: 0,
    };
    if (source === "stripe") {
      for (const c of charges) {
        if (!inMonth(c.fecha.getTime())) continue;
        if (c.estado === "Pagado") {
          m.cobros++;
          m.cobrado += c.total;
          m.bruto += c.bruto;
          m.comision += c.comision;
          m.neto += c.neto;
        } else if (c.estado === "Fallido") m.fallidos++;
      }
    } else {
      // Estimado: lo que pagaría al mes cada cliente activo al cierre.
      for (const l of life) {
        if (!(l.start <= end && (l.end === null || l.end > end)) || isPendingOnly(l.s, 0) || !l.s.plans) continue;
        const amt = l.s.amount ?? l.s.plans.amount;
        const mult = l.s.plans.interval === "week" ? 52 / 12 : 1;
        const cut = cutFromInvoicePercent(amt, l.s.application_fee_percent);
        m.cobros += Math.round(mult);
        m.bruto += Math.round(amt * mult);
        m.comision += Math.round(cut * mult);
        m.cobrado += Math.round(totalWithFee(amt) * mult);
        m.neto += Math.round((amt - cut) * mult);
      }
    }
    return m;
  });

  // Clientes.
  const t = now.getTime();
  const clients: ClientRow[] = life
    .filter((l) => !isPendingOnly(l.s, 0))
    .map(({ s, start, end }) => {
      const p = s.plans;
      const precio = s.amount ?? p?.amount ?? 0;
      const paid = paidBySub.get(s.stripe_subscription_id);
      let estado = "Al día";
      if (s.status === "canceled" || s.status === "incomplete_expired") estado = "Baja";
      else if (isPending(s.status)) estado = "Pago pendiente";
      else if (s.cancel_at_period_end) estado = "Cancela al terminar el periodo";
      const riesgo =
        estado === "Pago pendiente" ? "Su último cobro no pasó" : estado === "Cancela al terminar el periodo" ? "Pidió cancelar" : null;
      return {
        nombre: s.student_name,
        email: s.email,
        telefono: s.phone || "",
        plan: p?.name || "—",
        frecuencia: p ? (p.interval === "week" ? "Semanal" : "Mensual") : "—",
        precio,
        mensualNeto: p ? Math.round(monthlyNet(precio, p.interval, s.application_fee_percent)) : 0,
        estado,
        alta: new Date(start),
        baja: end ? new Date(end) : null,
        meses: Math.max(0, Math.round((((end ?? t) - start) / (30.44 * DAY)) * 10) / 10),
        proximoCobro: estado === "Baja" || !s.current_period_end ? null : new Date(s.current_period_end),
        cobros: paid?.n ?? 0,
        totalNeto: paid?.neto ?? 0,
        riesgo,
      };
    })
    .sort((a, b) => b.alta.getTime() - a.alta.getTime());

  const activeSubs = subs.filter((s) => isActive(s.status) || s.status === "past_due" || s.status === "unpaid");
  // Activos = todos los que no se han dado de baja (incluye a los que tienen un pago pendiente).
  const activeClients = clients.filter((c) => c.estado !== "Baja");
  const mrr = activeClients.reduce((a, c) => a + c.mensualNeto, 0);

  // Por plan (sobre los clientes activos).
  const planMap = new Map<string, PlanStat>();
  for (const s of activeSubs) {
    const p = s.plans;
    const k = s.plan_id || "sin-plan";
    const ps = planMap.get(k) || { name: p?.name || "Sin plan", interval: p?.interval || "month", clientes: 0, mrr: 0, share: 0, neto12: 0 };
    ps.clientes++;
    if (p) ps.mrr += monthlyNet(s.amount ?? p.amount, p.interval, s.application_fee_percent);
    planMap.set(k, ps);
  }
  for (const c of charges) {
    if (c.estado !== "Pagado") continue;
    const ps = [...planMap.values()].find((x) => x.name === c.plan);
    if (ps) ps.neto12 += c.neto;
  }
  const plans = [...planMap.values()]
    .map((p) => ({ ...p, mrr: Math.round(p.mrr), share: mrr > 0 ? p.mrr / mrr : 0 }))
    .sort((a, b) => b.mrr - a.mrr);

  // Antigüedad de los clientes activos.
  const buckets = [
    { label: "Menos de 1 mes", min: 0, max: 1 },
    { label: "1 a 3 meses", min: 1, max: 3 },
    { label: "3 a 6 meses", min: 3, max: 6 },
    { label: "6 a 12 meses", min: 6, max: 12 },
    { label: "Más de 1 año", min: 12, max: Infinity },
  ];
  const tenure = buckets.map((b) => ({ label: b.label, n: activeClients.filter((c) => c.meses >= b.min && c.meses < b.max).length }));

  // Bajas y retención.
  const d30 = t - 30 * DAY;
  const activosHace30 = aliveAt(d30);
  const bajas30 = life.filter((l) => l.end !== null && l.end > d30).length;
  const churn30 = activosHace30 > 0 ? (bajas30 / activosHace30) * 100 : null;
  const old = life.filter((l) => !isPendingOnly(l.s, 0) && l.start <= t - 90 * DAY);
  const retencion90 = old.length ? (old.filter((l) => (l.end ?? t) - l.start >= 90 * DAY).length / old.length) * 100 : null;

  const cur = months[months.length - 1];
  const prev = months[months.length - 2];
  const neto12 = months.reduce((a, m) => a + m.neto, 0);
  const payers = clients.filter((c) => c.cobros > 0);
  const atRisk = clients.filter((c) => c.riesgo);

  return {
    source,
    generatedAt: now,
    months,
    kpis: {
      activos: activeClients.length,
      activosHace30,
      mrr: Math.round(mrr),
      netoMes: cur.neto,
      netoMesAnterior: prev.neto,
      neto12,
      ticket: activeClients.length ? Math.round(mrr / activeClients.length) : 0,
      churn30,
      retencion90,
      antiguedad: activeClients.length ? Math.round((activeClients.reduce((a, c) => a + c.meses, 0) / activeClients.length) * 10) / 10 : 0,
      fallidos30: charges.filter((c) => c.estado === "Fallido" && c.fecha.getTime() > d30).length,
      porCobrar: charges.filter((c) => c.estado !== "Pagado").reduce((a, c) => a + c.total, 0),
      enRiesgo: atRisk.length,
      valorCliente: payers.length ? Math.round(payers.reduce((a, c) => a + c.totalNeto, 0) / payers.length) : 0,
      semanal: activeClients.filter((c) => c.frecuencia === "Semanal").length,
      pendientes: activeClients.filter((c) => c.estado === "Pago pendiente").length,
      mensual: activeClients.filter((c) => c.frecuencia === "Mensual").length,
    },
    plans,
    tenure,
    clients,
    charges,
    atRisk,
  };
}
