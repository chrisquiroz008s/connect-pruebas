export const money = (centavos: number) =>
  "$" + (centavos / 100).toLocaleString("es-MX", { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + " MXN";

export const per = (interval: string) => (interval === "week" ? "por semana" : "al mes");

export const date = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" }) : "—";

export function statusInfo(status: string, cancelAtEnd = false) {
  if (status === "active" || status === "trialing")
    return cancelAtEnd ? { label: "Cancela al terminar el periodo", tone: "warn" } : { label: "Al día", tone: "ok" };
  if (status === "past_due" || status === "unpaid") return { label: "Pago pendiente", tone: "warn" };
  if (status === "canceled" || status === "incomplete_expired") return { label: "Baja", tone: "off" };
  return { label: "Pendiente", tone: "warn" };
}

export function slugify(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "academia";
}

// Cargo por servicio que paga el alumno para que a la academia le llegue el precio completo.
// Cubre las comisiones de Stripe en México con tarjeta nacional: 3.6% + $3 por cobro y 0.7% de
// Billing (suscripciones), más 16% de IVA sobre esas comisiones.
export const FEE_RATE = (0.036 + 0.007) * 1.16;
export const FEE_FIXED = 300 * 1.16; // centavos
export const serviceFee = (centavos: number) =>
  Math.ceil((centavos + FEE_FIXED) / (1 - FEE_RATE)) - centavos;
export const totalWithFee = (centavos: number) => centavos + serviceFee(centavos);

// Comisión de Connect: un porcentaje del precio del plan (sin contar el cargo por servicio).
// Stripe aplica el porcentaje sobre el total de la factura (plan + cargo por servicio), así que lo
// convertimos para que equivalga al porcentaje elegido sobre el precio del plan.
export const DEFAULT_PLATFORM_FEE = 3;
export const connectCut = (centavos: number, pct: number) => Math.round((centavos * pct) / 100);
export const academyNet = (centavos: number, pct: number) => centavos - connectCut(centavos, pct);
export const invoiceFeePercent = (centavos: number, pct: number) =>
  pct > 0 ? Math.round(((pct * centavos) / totalWithFee(centavos)) * 100) / 100 : 0;
// Lo que se queda Connect de un cobro, a partir del porcentaje guardado en Stripe (sobre el total).
export const cutFromInvoicePercent = (centavos: number, invoicePct: number | null) =>
  invoicePct ? Math.round((totalWithFee(centavos) * invoicePct) / 100) : 0;
// Al revés: de lo que pagó el cliente (plan + cargo por servicio) sacamos el precio del plan.
export const planFromTotal = (total: number) => Math.max(0, Math.round(total * (1 - FEE_RATE) - FEE_FIXED));
