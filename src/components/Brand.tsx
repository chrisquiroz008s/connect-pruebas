import Link from "next/link";

export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="10" fill="#4B3FE0" />
      <path d="M6 17h4l3-7 4 13 3-9 2 3h4" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function TopBar({ right, subtitle = "Cobros automáticos para academias" }: { right?: React.ReactNode; subtitle?: string }) {
  return (
    <header className="glass topbar enter">
      <Link href="/" className="brand">
        <Logo />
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
