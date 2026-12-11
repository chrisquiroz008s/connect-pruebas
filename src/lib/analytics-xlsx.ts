import "server-only";
import ExcelJS from "exceljs";
import type { Analytics } from "./analytics";
import { monthLabel } from "./analytics";

// Excel del Análisis by Connect: Resumen, Mes por mes, Planes, Clientes y Cobros.
const BRAND = "FF4B3FE0";
const INK = "FF15152A";
const MONEY = '"$"#,##0.00';
const TZ_OFFSET = 7 * 3600_000; // Excel no maneja zonas: guardamos la hora de Sonora (UTC-7)
const local = (d: Date | null) => (d ? new Date(d.getTime() - TZ_OFFSET) : null);
const pesos = (c: number) => Math.round(c) / 100;

type Col = { header: string; key: string; width: number; fmt?: string };

function sheet(wb: ExcelJS.Workbook, name: string, title: string, subtitle: string, cols: Col[], rows: Record<string, unknown>[]) {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 4 }] });
  ws.columns = cols.map((c) => ({ key: c.key, width: c.width }));
  ws.getCell("A1").value = title;
  ws.getCell("A1").font = { bold: true, size: 16, color: { argb: INK } };
  ws.getCell("A2").value = subtitle;
  ws.getCell("A2").font = { size: 10, color: { argb: "FF55566A" } };
  const head = ws.getRow(4);
  cols.forEach((c, i) => {
    const cell = head.getCell(i + 1);
    cell.value = c.header;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BRAND } };
    cell.alignment = { vertical: "middle" };
  });
  head.height = 22;
  rows.forEach((r) => {
    const row = ws.addRow(r);
    cols.forEach((c, i) => { if (c.fmt) row.getCell(i + 1).numFmt = c.fmt; });
  });
  if (rows.length) ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4 + rows.length, column: cols.length } };
  return ws;
}

export async function analyticsWorkbook(a: Analytics, academyName: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Análisis by Connect";
  wb.created = a.generatedAt;
  const stamp = a.generatedAt.toLocaleString("es-MX", { timeZone: "America/Hermosillo", dateStyle: "long", timeStyle: "short" });
  const sub = `${academyName} · generado el ${stamp}${a.source === "estimado" ? " · ingresos estimados" : ""}`;
  const k = a.kpis;

  // Resumen
  const ws = wb.addWorksheet("Resumen");
  ws.columns = [{ width: 44 }, { width: 22 }, { width: 50 }];
  ws.getCell("A1").value = "Análisis by Connect";
  ws.getCell("A1").font = { bold: true, size: 20, color: { argb: BRAND } };
  ws.getCell("A2").value = sub;
  ws.getCell("A2").font = { size: 10, color: { argb: "FF55566A" } };
  const kpis: [string, number | string, string, string?][] = [
    ["Clientes activos", k.activos, `${k.mensual} mensuales y ${k.semanal} semanales`],
    ["Clientes activos hace 30 días", k.activosHace30, ""],
    ["Ingreso mensual recurrente (neto)", pesos(k.mrr), "Lo que te queda al mes, ya sin la comisión de Connect", MONEY],
    [`Neto cobrado en ${monthLabel(a.months[a.months.length - 1].key, true)}`, pesos(k.netoMes), "", MONEY],
    ["Neto cobrado el mes pasado", pesos(k.netoMesAnterior), "", MONEY],
    ["Neto en los últimos 12 meses", pesos(k.neto12), "", MONEY],
    ["Ticket promedio mensual", pesos(k.ticket), "Por cliente activo", MONEY],
    ["Lo que deja un cliente en promedio", pesos(k.valorCliente), "Neto histórico de los clientes que han pagado", MONEY],
    ["Bajas en 30 días", k.churn30 === null ? "—" : k.churn30 / 100, "De los clientes que tenías hace un mes", "0.0%"],
    ["Se quedan 3 meses o más", k.retencion90 === null ? "—" : k.retencion90 / 100, "De los clientes que entraron hace más de 3 meses", "0.0%"],
    ["Antigüedad promedio (meses)", k.antiguedad, "Clientes activos", "0.0"],
    ["Cobros fallidos en 30 días", k.fallidos30, ""],
    ["Dinero por recuperar", pesos(k.porCobrar), "Cobros fallidos o pendientes", MONEY],
    ["Clientes en riesgo", k.enRiesgo, "Con pago pendiente o que pidieron cancelar"],
  ];
  const h = ws.getRow(4);
  ["Indicador", "Valor", "Nota"].forEach((t, i) => {
    const c = h.getCell(i + 1);
    c.value = t;
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BRAND } };
  });
  kpis.forEach(([label, value, note, fmt]) => {
    const r = ws.addRow([label, value, note]);
    r.getCell(1).font = { bold: true };
    if (fmt && typeof value === "number") r.getCell(2).numFmt = fmt;
    r.getCell(2).alignment = { horizontal: "right" };
    r.getCell(3).font = { color: { argb: "FF55566A" } };
  });

  sheet(wb, "Mes por mes", "Mes por mes", sub, [
    { header: "Mes", key: "mes", width: 18 },
    { header: "Altas", key: "altas", width: 9 },
    { header: "Bajas", key: "bajas", width: 9 },
    { header: "Activos al cierre", key: "activos", width: 16 },
    { header: "Cobros", key: "cobros", width: 9 },
    { header: "Cobros fallidos", key: "fallidos", width: 15 },
    { header: "Cobrado a clientes", key: "cobrado", width: 18, fmt: MONEY },
    { header: "Precio de planes", key: "bruto", width: 17, fmt: MONEY },
    { header: "Comisión Connect", key: "comision", width: 17, fmt: MONEY },
    { header: "Neto para la academia", key: "neto", width: 21, fmt: MONEY },
  ], a.months.map((m) => ({
    mes: monthLabel(m.key, true), altas: m.altas, bajas: m.bajas, activos: m.activos, cobros: m.cobros, fallidos: m.fallidos,
    cobrado: pesos(m.cobrado), bruto: pesos(m.bruto), comision: pesos(m.comision), neto: pesos(m.neto),
  })));

  sheet(wb, "Planes", "Ingreso por plan", sub, [
    { header: "Plan", key: "plan", width: 26 },
    { header: "Frecuencia", key: "freq", width: 12 },
    { header: "Clientes activos", key: "clientes", width: 16 },
    { header: "Ingreso mensual (neto)", key: "mrr", width: 22, fmt: MONEY },
    { header: "% del ingreso", key: "share", width: 14, fmt: "0.0%" },
    { header: "Neto cobrado (12 meses)", key: "neto12", width: 22, fmt: MONEY },
  ], a.plans.map((p) => ({
    plan: p.name, freq: p.interval === "week" ? "Semanal" : "Mensual", clientes: p.clientes, mrr: pesos(p.mrr), share: p.share, neto12: pesos(p.neto12),
  })));

  sheet(wb, "Clientes", "Clientes", sub, [
    { header: "Nombre", key: "nombre", width: 24 },
    { header: "Correo", key: "email", width: 28 },
    { header: "Teléfono", key: "telefono", width: 15 },
    { header: "Plan", key: "plan", width: 20 },
    { header: "Frecuencia", key: "frecuencia", width: 12 },
    { header: "Precio", key: "precio", width: 12, fmt: MONEY },
    { header: "Te deja al mes", key: "mensualNeto", width: 15, fmt: MONEY },
    { header: "Estado", key: "estado", width: 26 },
    { header: "Alta", key: "alta", width: 13, fmt: "dd/mm/yyyy" },
    { header: "Baja", key: "baja", width: 13, fmt: "dd/mm/yyyy" },
    { header: "Antigüedad (meses)", key: "meses", width: 18, fmt: "0.0" },
    { header: "Próximo cobro", key: "proximo", width: 15, fmt: "dd/mm/yyyy" },
    { header: "Cobros pagados", key: "cobros", width: 15 },
    { header: "Total neto pagado", key: "total", width: 18, fmt: MONEY },
  ], a.clients.map((c) => ({
    nombre: c.nombre, email: c.email, telefono: c.telefono, plan: c.plan, frecuencia: c.frecuencia,
    precio: pesos(c.precio), mensualNeto: pesos(c.mensualNeto), estado: c.estado,
    alta: local(c.alta), baja: local(c.baja), meses: c.meses, proximo: local(c.proximoCobro), cobros: c.cobros, total: pesos(c.totalNeto),
  })));

  sheet(wb, "Cobros", "Cobros (últimos 12 meses)", sub, [
    { header: "Fecha", key: "fecha", width: 17, fmt: "dd/mm/yyyy hh:mm" },
    { header: "Cliente", key: "cliente", width: 24 },
    { header: "Correo", key: "email", width: 28 },
    { header: "Plan", key: "plan", width: 20 },
    { header: "Estado", key: "estado", width: 11 },
    { header: "Intentos", key: "intentos", width: 10 },
    { header: "Cobrado al cliente", key: "total", width: 18, fmt: MONEY },
    { header: "Cargo por servicio", key: "cargo", width: 18, fmt: MONEY },
    { header: "Precio del plan", key: "bruto", width: 16, fmt: MONEY },
    { header: "Comisión Connect", key: "comision", width: 17, fmt: MONEY },
    { header: "Neto para la academia", key: "neto", width: 21, fmt: MONEY },
  ], a.charges.map((c) => ({
    fecha: local(c.fecha), cliente: c.cliente, email: c.email, plan: c.plan, estado: c.estado, intentos: c.intentos,
    total: pesos(c.total), cargo: pesos(c.cargoServicio), bruto: pesos(c.bruto), comision: pesos(c.comision), neto: pesos(c.neto),
  })));

  return Buffer.from(await wb.xlsx.writeBuffer());
}
