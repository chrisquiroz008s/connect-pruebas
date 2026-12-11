import { requireAcademy } from "@/lib/auth";
import { getAnalytics } from "@/lib/analytics";
import { analyticsWorkbook } from "@/lib/analytics-xlsx";
import { slugify } from "@/lib/format";

export const dynamic = "force-dynamic";

// Descarga el Análisis by Connect de la academia en Excel (.xlsx).
export async function GET() {
  const { academy } = await requireAcademy();
  const a = await getAnalytics(academy);
  const buf = await analyticsWorkbook(a, academy.name);
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Hermosillo" }).format(a.generatedAt);
  const file = `analisis-connect-${slugify(academy.name)}-${day}.xlsx`;
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "no-store",
    },
  });
}
