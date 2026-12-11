import { monthLabel, type Analytics } from "@/lib/analytics";
import { money, date } from "@/lib/format";
import { TopBar, StripeBadge, LogoutButton, Logo } from "@/components/Brand";
import { AcademyTabs } from "@/components/AcademyTabs";
import { BarChart, UpDownChart, LineChart, HBars } from "@/components/Charts";

const short = (c: number) => {
  const v = c / 100;
  if (v >= 1_000_000) return `$${Math.round(v / 100_000) / 10}M`;
  if (v >= 1000) return `$${Math.round(v / 100) / 10}k`;
  return `$${Math.round(v)}`;
};
// Cifra grande de las tarjetas: pesos sin centavos y "MXN" chiquito.
const Big = ({ c }: { c: number }) => (
  <>${Math.round(c / 100).toLocaleString("es-MX")}<small className="unit">MXN</small></>
);
const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 10) / 10}%`);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function AnalisisView({ a, name }: { a: Analytics; name: string }) {
  const k = a.kpis;
  const curMonth = a.months[a.months.length - 1];
  const hasData = a.clients.length > 0;

  return (
    <>
      <TopBar subtitle="Panel de la academia" href="/academia" right={<><StripeBadge connected /><LogoutButton /></>} />
      <div className="stack cascade" style={{ paddingTop: 28, gap: 18 }}>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
          <div className="stack" style={{ gap: 6 }}>
            <span className="by-connect"><Logo size={18} /> Análisis by Connect</span>
            <h1 style={{ fontSize: 40 }}>{name}</h1>
            <p className="muted small">
              Cómo van tus clientes y tu dinero en los últimos 12 meses.{" "}
              {a.source === "stripe" ? "Con los cobros reales de tu cuenta de Stripe." : "Ingresos estimados con el precio de cada cliente (no pudimos leer Stripe ahorita)."}
            </p>
          </div>
          <div className="row">
            <AcademyTabs current="analisis" />
            <a className="btn" href="/academia/analisis/excel" download>Exportar a Excel</a>
          </div>
        </div>

        <div className="kpis">
          <div className="glass card kpi">
            <span className="muted small">Clientes activos</span>
            <span className="stat">{k.activos}</span>
            <span className="hint">
              {k.activos - k.activosHace30 >= 0 ? "+" : ""}{k.activos - k.activosHace30} vs. hace 30 días · {k.mensual} mensuales, {k.semanal} semanales{k.pendientes ? ` · ${k.pendientes} con pago pendiente` : ""}
            </span>
          </div>
          <div className="glass card kpi">
            <span className="muted small">Ingreso mensual recurrente</span>
            <span className="stat"><Big c={k.mrr} /></span>
            <span className="hint">Lo que te queda al mes, ya sin la comisión de Connect</span>
          </div>
          <div className="glass card kpi">
            <span className="muted small">Cobrado en {monthLabel(curMonth.key, true)}</span>
            <span className="stat"><Big c={k.netoMes} /></span>
            <span className="hint">
              Mes en curso, neto para ti · el mes pasado fueron {money(k.netoMesAnterior)}
            </span>
          </div>
          <div className="glass card kpi">
            <span className="muted small">Neto en 12 meses</span>
            <span className="stat"><Big c={k.neto12} /></span>
            <span className="hint">Un cliente te ha dejado {money(k.valorCliente)} en promedio</span>
          </div>
          <div className="glass card kpi">
            <span className="muted small">Ticket promedio</span>
            <span className="stat"><Big c={k.ticket} /></span>
            <span className="hint">Por cliente activo, al mes</span>
          </div>
          <div className="glass card kpi">
            <span className="muted small">Bajas en 30 días</span>
            <span className="stat">{pct(k.churn30)}</span>
            <span className="hint">De los clientes que tenías hace un mes</span>
          </div>
          <div className="glass card kpi">
            <span className="muted small">Se quedan 3 meses o más</span>
            <span className="stat">{pct(k.retencion90)}</span>
            <span className="hint">Antigüedad promedio: {k.antiguedad} meses</span>
          </div>
          <div className="glass card kpi">
            <span className="muted small">Cobros por recuperar</span>
            <span className="stat" style={{ color: k.porCobrar > 0 ? "var(--warn-fg)" : undefined }}><Big c={k.porCobrar} /></span>
            <span className="hint">{plural(k.fallidos30, "cobro fallido", "cobros fallidos")} en 30 días · {plural(k.enRiesgo, "cliente", "clientes")} en riesgo</span>
          </div>
        </div>

        {!hasData && (
          <div className="glass card"><p className="muted">Todavía no hay clientes para analizar. En cuanto se inscriban con tu enlace, aquí verás sus números.</p></div>
        )}

        <div className="glass card stack">
          <div className="an-head">
            <h2>Ingresos netos por mes</h2>
            <span className="muted small">Lo que te llega después de la comisión de Connect{a.source === "estimado" ? " (estimado)" : ""}</span>
          </div>
          <BarChart
            label="Ingresos netos por mes"
            fmt={short}
            data={a.months.map((m) => ({
              label: m.label,
              value: m.neto,
              tip: `${monthLabel(m.key, true)}\nNeto: ${money(m.neto)}\nCobrado a clientes: ${money(m.cobrado)}\nComisión Connect: ${money(m.comision)}\n${plural(m.cobros, "cobro", "cobros")}`,
            }))}
          />
        </div>

        <div className="an-split">
          <div className="glass card stack">
            <div className="an-head"><h2>Clientes activos</h2><span className="muted small">Al cierre de cada mes</span></div>
            <LineChart label="Clientes activos por mes" data={a.months.map((m) => ({ label: m.label, value: m.activos, tip: `${monthLabel(m.key, true)}\n${plural(m.activos, "cliente activo", "clientes activos")}` }))} />
          </div>
          <div className="glass card stack">
            <div className="an-head"><h2>Altas y bajas</h2><span className="muted small">Clientes que entran y que se van</span></div>
            <UpDownChart label="Altas y bajas por mes" data={a.months.map((m) => ({ label: m.label, up: m.altas, down: m.bajas, tip: `${monthLabel(m.key, true)}\nAltas: ${m.altas}\nBajas: ${m.bajas}\nNeto: ${m.altas - m.bajas >= 0 ? "+" : ""}${m.altas - m.bajas}` }))} />
          </div>
        </div>

        <div className="an-split">
          <div className="glass card stack">
            <div className="an-head"><h2>Ingreso por plan</h2><span className="muted small">Ingreso mensual recurrente de cada plan</span></div>
            {a.plans.length === 0 ? <p className="muted small">Sin clientes activos todavía.</p> : (
              <HBars fmt={(c) => `$${Math.round(c / 100).toLocaleString("es-MX")}`} data={a.plans.map((p) => ({
                label: p.name,
                sub: `${plural(p.clientes, "cliente", "clientes")} · ${Math.round(p.share * 100)}%`,
                value: p.mrr,
                tip: `${p.name} (${p.interval === "week" ? "semanal" : "mensual"})\n${plural(p.clientes, "cliente activo", "clientes activos")}\n${money(p.mrr)} al mes\n${money(p.neto12)} cobrados en 12 meses`,
              }))} />
            )}
          </div>
          <div className="glass card stack">
            <div className="an-head"><h2>Antigüedad de tus clientes</h2><span className="muted small">Clientes activos según cuánto llevan contigo</span></div>
            <HBars fmt={(v) => String(v)} data={a.tenure.map((t) => ({ label: t.label, value: t.n, tip: `${t.label}: ${plural(t.n, "cliente", "clientes")}` }))} />
          </div>
        </div>

        <div className="glass card stack">
          <div className="an-head">
            <h2>Clientes en riesgo</h2>
            <span className="muted small">Mándales un mensaje antes de que se vayan</span>
          </div>
          {a.atRisk.length === 0 ? <p className="muted small">Nadie en riesgo. Todos tus clientes están al día.</p> : (
            <div className="table">
              <table className="an-table">
                <thead><tr><th>Cliente</th><th>Plan</th><th>Motivo</th><th>Próximo cobro</th><th className="num">Lleva</th></tr></thead>
                <tbody>
                  {a.atRisk.map((c) => (
                    <tr key={c.email + c.alta.getTime()}>
                      <td><b>{c.nombre}</b><div className="muted small">{c.email}{c.telefono ? ` · ${c.telefono}` : ""}</div></td>
                      <td>{c.plan}</td>
                      <td><span className="chip warn">{c.riesgo}</span></td>
                      <td>{c.proximoCobro ? date(c.proximoCobro.toISOString()) : "—"}</td>
                      <td className="num">{c.meses} meses</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="glass card stack">
          <div className="an-head">
            <h2>Mes por mes</h2>
            <span className="muted small">Los mismos números en tabla · también vienen en el Excel</span>
          </div>
          <div className="table">
            <table className="an-table">
              <thead>
                <tr><th>Mes</th><th className="num">Altas</th><th className="num">Bajas</th><th className="num">Activos</th><th className="num">Cobros</th><th className="num">Fallidos</th><th className="num">Cobrado</th><th className="num">Comisión Connect</th><th className="num">Neto para ti</th></tr>
              </thead>
              <tbody>
                {[...a.months].reverse().map((m) => (
                  <tr key={m.key}>
                    <td><b>{monthLabel(m.key, true)}</b></td>
                    <td className="num">{m.altas}</td>
                    <td className="num">{m.bajas}</td>
                    <td className="num">{m.activos}</td>
                    <td className="num">{m.cobros}</td>
                    <td className="num">{m.fallidos}</td>
                    <td className="num">{money(m.cobrado)}</td>
                    <td className="num">{money(m.comision)}</td>
                    <td className="num"><b>{money(m.neto)}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <p className="muted small" style={{ textAlign: "center" }}>
          Análisis by Connect · actualizado {a.generatedAt.toLocaleString("es-MX", { timeZone: "America/Hermosillo", dateStyle: "medium", timeStyle: "short" })}
        </p>
      </div>
    </>
  );
}
