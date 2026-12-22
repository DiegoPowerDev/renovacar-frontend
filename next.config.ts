import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,
  // Indicador de desarrollo arriba a la derecha (no tapa la tarjeta de usuario ni el botón del asistente)
  devIndicators: { position: "top-right" },
};

export default nextConfig;
