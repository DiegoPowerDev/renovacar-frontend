import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,
  // Indicador de desarrollo a la derecha (no tapa la tarjeta de usuario)
  devIndicators: { position: "bottom-right" },
};

export default nextConfig;
