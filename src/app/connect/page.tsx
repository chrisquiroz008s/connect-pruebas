import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { money, cutFromInvoicePercent } from "@/lib/format";
import { TopBar, LogoutButton } from "@/components/Brand";
import { Submit } from "@/components/Submit";
import { createAcademy } from "./actions";

type SP = Promise<Record<string, string | undefined>>;

export default async function ConnectAdmin({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const admin = await requireAdmin();
  const supabase = db();
  const [{ data: academies }, { data: accounts }, { data: subs }, { data: plans }] = await Promise.all([
    supabase.from("academies").select("id, name, slug, stripe_account_id, charges_enabled, active, created_at").order("created_at", { ascending: false }),
    supabase.from("accounts").select("academy_id, username, password_hash").eq("role", "academy"),
    supabase.from("subscriptions").select("academy_id, status, amount, application_fee_percent, plans(amount, interval)"),
    supabase.from("plans").select("academy_id").eq("active", true),
  ]);

  const list = academies || [];
  const accBy = new Map((accounts || []).map((a) => [a.academy_id, a]));
  const live = (subs || []).filter((s) => s.status === "active" || s.status === "trialing");
  const monthly = (s: (typeof live)[number]) => {
    const p = s.plans as unknown as { amount: number; interval: string } | null;
    const a = s.amount ?? p?.amount ?? 0;
    return p ? (p.interval === "week" ? (a * 52) / 12 : a) : 0;
  };
  const totalMrr = live.reduce((sum, s) => sum + monthly(s), 0);
  // Lo que gana Connect al mes con su comisión.
  const connectMrr = live.reduce((sum, s) => {
    const p = s.plans as unknown as { amount: number; interval: string } | null;
    if (!p) return sum;
    const cut = cutFromInvoicePercent(s.amount ?? p.amount, s.application_fee_percent);
    return sum + (p.interval === "week" ? (cut * 52) / 12 : cut);
  }, 0);
  const connected = list.filter((a) => a.charges_enabled).length;

  return (
    <>
      <TopBar dark href="/connect" subtitle="Administración" right={<><span className="muted small">{admin.username}</span><LogoutButton /></>} />
      <div className="stack cascade" style={{ paddingTop: 28, gap: 18 }}>
        <div className="stack enter" style={{ gap: 6 }}>
          <span className="eyebrow">Panel de Connect</span>
          <h1 style={{ fontSize: 40 }}>Academias</h1>
        </div>

        {sp.error && <div className="notice err">{sp.error}</div>}
        {sp.ok && <div className="notice ok">{sp.ok}</div>}

        <div className="grid enter">
          <div className="glass card"><div className="muted small">Academias registradas</div><div className="stat">{list.length}</div></div>
          <div className="glass card"><div className="muted small">Conectadas a Stripe</div><div className="stat">{connected}</div></div>
          <div className="glass card"><div className="muted small">Alumnos al día</div><div className="stat">{live.length}</div></div>
          <div className="glass card"><div className="muted small">Cobros mensuales de las academias</div><div className="stat">{money(Math.round(totalMrr))}</div></div>
          <div className="glass card"><div className="muted small">Ganancia de Connect al mes</div><div className="stat">{money(Math.round(connectMrr))}</div></div>
        </div>

        <div className="admin-split">
          <div className="glass card stack enter" style={{ minWidth: 0 }}>
            <h2 style={{ fontSize: 22 }}>Todas las academias</h2>
            <div className="table">
              <table>
                <thead>
                  <tr><th>Academia</th><th>Usuario</th><th>Stripe</th><th>Planes</th><th>Alumnos</th><th /></tr>
                </thead>
                <tbody>
                  {list.map((a) => {
                    const acc = accBy.get(a.id);
                    const nPlans = (plans || []).filter((p) => p.academy_id === a.id).length;
                    const nSubs = live.filter((s) => s.academy_id === a.id).length;
                    return (
                      <tr key={a.id}>
                        <td><b>{a.name}</b>{!a.active && <> <span className="chip off">Desactivada</span></>}<div className="muted small">/a/{a.slug}</div></td>
                        <td>
                          {acc ? <span className="code" style={{ padding: "4px 8px" }}>{acc.username}</span> : <span className="muted">—</span>}
                          {acc && !acc.password_hash && <div className="muted small" style={{ marginTop: 4 }}>Aún no crea contraseña</div>}
                        </td>
                        <td>
                          <span className={`chip ${a.charges_enabled ? "ok" : a.stripe_account_id ? "warn" : "off"}`}>
                            {a.charges_enabled ? "Conectada" : a.stripe_account_id ? "En revisión" : "Sin conectar"}
                          </span>
                        </td>
                        <td>{nPlans}</td>
                        <td>{nSubs}</td>
                        <td style={{ textAlign: "right" }}><Link className="btn ghost" style={{ height: 38, fontSize: 14 }} href={`/connect/academias/${a.id}`}>Abrir</Link></td>
                      </tr>
                    );
                  })}
                  {list.length === 0 && (
                    <tr><td colSpan={6} className="muted" style={{ textAlign: "center", padding: 32 }}>Todavía no hay academias. Da de alta la primera.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <form action={createAcademy} className="glass card stack enter">
            <h2 style={{ fontSize: 22 }}>Nueva academia</h2>
            <label>Nombre<input name="name" required placeholder="Estudio Luna" /></label>
            <label>Descripción corta (opcional)<input name="description" placeholder="Danza contemporánea y ballet" /></label>
            <label>Correo de la academia (opcional)<input name="email" type="email" placeholder="contacto@academia.com" /></label>
            <label>Comisión de Connect (%)<input name="fee_percent" type="number" min="0" max="30" step="0.01" defaultValue="3" /></label>
            <label>Usuario (opcional)<input name="username" autoCapitalize="none" spellCheck={false} placeholder="Se genera solo si lo dejas vacío" /></label>
            <p className="muted small">Connect le da un usuario y un código de activación. La primera vez la academia escribe los dos y crea su propia contraseña.</p>
            <Submit className="btn" pendingText="Creando…">Dar de alta</Submit>
          </form>
        </div>
      </div>
    </>
  );
}
