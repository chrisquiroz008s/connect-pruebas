import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Connect · Cobros automáticos para academias",
  description: "Suscripciones semanales o mensuales para academias de baile, gimnasia y deporte.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>
        <div className="bg" aria-hidden="true">
          <div className="orb a" />
          <div className="orb b" />
          <div className="orb c" />
        </div>
        <div className="shell">{children}</div>
      </body>
    </html>
  );
}
