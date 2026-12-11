import { redirect } from "next/navigation";
import { LoginFlow } from "@/components/LoginFlow";
import { currentAccount } from "@/lib/auth";

// Inicio de Connect: una sola entrada para administradores y academias.
export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  // Si Supabase manda el enlace mágico del alumno a la raíz, lo pasamos al canje de sesión.
  if (sp.code) redirect(`/auth/callback?code=${encodeURIComponent(sp.code)}&next=/mi-cuenta`);

  const acc = await currentAccount();
  if (acc?.role === "admin") redirect("/connect");
  if (acc?.role === "academy") redirect("/academia");

  return (
    <>
      <div className="dark-bg" aria-hidden="true" />
      <div className="dark">
        <LoginFlow />
      </div>
    </>
  );
}
