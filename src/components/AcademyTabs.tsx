import Link from "next/link";

// Pestañas del panel de la academia: Clientes y Análisis by Connect.
export function AcademyTabs({ current }: { current: "clientes" | "analisis" }) {
  return (
    <nav className="tabs" aria-label="Secciones del panel">
      <Link href="/academia" aria-current={current === "clientes" ? "page" : undefined}>Clientes</Link>
      <Link href="/academia/analisis" aria-current={current === "analisis" ? "page" : undefined}>Análisis</Link>
    </nav>
  );
}
