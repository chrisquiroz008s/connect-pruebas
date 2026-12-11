import Link from "next/link";
import { logout } from "@/lib/session-actions";

export function Logo({ size = 32, dark = false }: { size?: number; dark?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="10" fill={dark ? "#fff" : "#4B3FE0"} />
      <path d="M6 17h4l3-7 4 13 3-9 2 3h4" fill="none" stroke={dark ? "#000" : "#fff"} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function TopBar({ right, subtitle = "Cobros automáticos para academias", href = "/", dark = false }: { right?: React.ReactNode; subtitle?: string; href?: string; dark?: boolean }) {
  return (
    <header className="glass topbar enter">
      <Link href={href} className="brand">
        <Logo dark={dark} />
        <span>
          <b>Connect</b>
          <small>{subtitle}</small>
        </span>
      </Link>
      <div className="row">{right}</div>
    </header>
  );
}

export function TestBanner() {
  return (
    <div className="notice warn" style={{ marginTop: 14 }}>
      Modo de prueba de Stripe: no se cobra dinero real. Usa la tarjeta 4242 4242 4242 4242, cualquier fecha futura y cualquier CVC.
    </div>
  );
}

// Indicador discreto para la esquina del panel de la academia.
export function StripeBadge({ connected }: { connected: boolean }) {
  return (
    <span className={`stripe-badge ${connected ? "on" : "off"}`}>
      <i aria-hidden="true" />
      {connected ? "Stripe conectado" : "Stripe pendiente"}
    </span>
  );
}

export function LogoutButton({ to = "/" }: { to?: string }) {
  return (
    <form action={logout}>
      <input type="hidden" name="to" value={to} />
      <button className="btn ghost">Salir</button>
    </form>
  );
}
