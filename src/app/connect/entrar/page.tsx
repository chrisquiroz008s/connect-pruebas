import { redirect } from "next/navigation";
import { Logo } from "@/components/Brand";
import { Submit } from "@/components/Submit";
import { currentAccount } from "@/lib/auth";
import { login } from "@/lib/session-actions";

export default async function AdminLogin({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const acc = await currentAccount();
  if (acc?.role === "admin") redirect("/connect");
  return (
    <div className="login-wrap">
      <div className="narrow stack" style={{ width: "100%" }}>
        <div className="stack enter" style={{ alignItems: "center", textAlign: "center", gap: 10 }}>
          <Logo size={56} dark />
          <h1 style={{ fontSize: 44 }}>Connect</h1>
          <p className="muted">Administración</p>
        </div>
        <form action={login} className="glass card stack enter">
          <input type="hidden" name="role" value="admin" />
          {sp.error && <div className="notice err">{sp.error}</div>}
          <label>Usuario<input name="username" required defaultValue={sp.u || ""} autoComplete="username" autoCapitalize="none" spellCheck={false} /></label>
          <label>Contraseña<input name="password" type="password" required autoComplete="current-password" /></label>
          <Submit className="btn block">Entrar</Submit>
        </form>
      </div>
    </div>
  );
}
