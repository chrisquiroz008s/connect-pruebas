import { redirect } from "next/navigation";
import { requireAcademy } from "@/lib/auth";
import { getAnalytics } from "@/lib/analytics";
import { AnalisisView } from "./view";

export const dynamic = "force-dynamic";

export default async function Analisis() {
  const { academy } = await requireAcademy();
  if (!academy.charges_enabled) redirect("/academia");
  const a = await getAnalytics(academy);
  return <AnalisisView a={a} name={academy.name} />;
}
