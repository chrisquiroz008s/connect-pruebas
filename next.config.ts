import type { NextConfig } from "next";

// App 100% dinámica (sesiones y pagos), así que no usamos cacheComponents.
const nextConfig: NextConfig = {
  // exceljs (exportar el análisis a Excel) se carga tal cual en el servidor, sin empaquetar.
  serverExternalPackages: ["exceljs"],
};

export default nextConfig;
