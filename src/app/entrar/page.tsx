import { redirect } from "next/navigation";

// Ruta antigua: el inicio de las academias ahora está en "/".
export default async function Entrar({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { next } = await searchParams;
  redirect(next?.startsWith("/mi-cuenta") ? "/mi-cuenta/entrar" : next?.startsWith("/connect") ? "/connect/entrar" : "/");
}
