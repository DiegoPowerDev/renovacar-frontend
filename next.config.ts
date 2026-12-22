import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,
  // Indicador de desarrollo (solo en dev) arriba a la izquierda: abajo tapa la tarjeta de
  // usuario y el asistente, y arriba a la derecha el botón de ayuda
  devIndicators: { position: "top-left" },
};

export default nextConfig;
