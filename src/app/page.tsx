"use client";

import { useEffect, useMemo, useRef } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import DashboardSidebar from "@/components/sidebar/dashboardSidebar";
import EmberParticles from "@/components/animations/EmberParticles";
import MainDashboard from "@/components/dashboard/mainDashboard";
import { useDashboardStore } from "@/stores/dashboardStore";
import { useBootstrapStore } from "@/stores/useBootstrapStore";
import { useAuthStore } from "@/stores/useAuthStore";
import { screens } from "@/content/screens";
import RegistrarVehiculo from "@/components/registro/RegistrarVehiculo";
import AsistenteChat from "@/components/asistente/AsistenteChat";
import Ayuda from "@/components/tutorial/Ayuda";

function Cargando({ texto, error }: { texto: string; error?: string | null }) {
  return (
    <div className="w-full h-dvh flex flex-col items-center justify-center gap-5 bg-zinc-950 text-white">
      <div className="relative">
        <div className="absolute inset-0 rounded-2xl bg-brand-500/25 rv-ping" />
        <div className="relative h-16 rounded-2xl bg-white px-3 flex items-center rv-pop">
          <Image src="/logo.webp" alt="Renova Car" width={169} height={50} className="h-12 w-auto object-contain" priority />
        </div>
      </div>
      <div className="w-40 h-1 rounded-full bg-white/10 overflow-hidden">
        <div className="h-full w-1/2 rounded-full bg-brand-500 rv-shimmer" style={{ animation: "rv-slide-load 1.1s ease-in-out infinite" }} />
      </div>
      <p className="text-sm text-white/65">{texto}</p>
      {error && <p className="text-sm text-rose-400 max-w-sm text-center">{error}</p>}
    </div>
  );
}

export default function Home() {
  const router = useRouter();
  const section = useDashboardStore((s) => s.section);
  const setSection = useDashboardStore((s) => s.setSection);
  const { ready, loading, error, startRealtime, stopRealtime } = useBootstrapStore();
  const { user, profile, loading: authLoading } = useAuthStore();
  const can = useAuthStore((s) => s.can);

  const visibleScreens = useMemo(
    () => screens.filter((s) => s.enable && (!s.permission || can(s.permission))),
    [can],
  );

  useEffect(() => {
    if (!authLoading && !user) router.replace("/login");
  }, [authLoading, user, router]);

  useEffect(() => {
    if (!user) return;
    startRealtime();
    return () => stopRealtime();
  }, [user, startRealtime, stopRealtime]);

  // Los propietarios (Anderson, Jadhyra) entran directo a su panel
  const inicioAplicado = useRef(false);
  useEffect(() => {
    if (inicioAplicado.current || !visibleScreens.length) return;
    inicioAplicado.current = true;
    if (section === "dashboard" && visibleScreens.some((s) => s.title === "Propietarios")) setSection("Propietarios");
  }, [visibleScreens, section, setSection]);

  // Si la sección actual ya no está permitida (p. ej. le quitaron un rol), ir al Dashboard
  useEffect(() => {
    if (!visibleScreens.length) return;
    const existe = visibleScreens.some((s) => s.title.toLowerCase() === section);
    if (!existe) {
      const dash = visibleScreens.find((s) => s.title.toLowerCase() === "dashboard");
      setSection((dash || visibleScreens[0]).title);
    }
  }, [section, visibleScreens, setSection]);

  if (authLoading || !user || !profile) return <Cargando texto="Verificando sesión…" />;
  const esSuperadmin = profile.roles.includes("superadmin");
  if (loading || !ready) return <Cargando texto="Cargando Renova Car…" error={error} />;

  const current =
    visibleScreens.find((e) => e.title.toLowerCase() === section) ||
    visibleScreens.find((e) => e.title.toLowerCase() === "dashboard") ||
    visibleScreens[0];
  const DashboardComponent = current?.component || MainDashboard;

  return (
    <div className="relative w-full h-dvh flex overflow-hidden bg-zinc-950 text-white">
      {/* Fondo: brillo suave + partículas detrás del contenido */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(1000px 520px at 85% -10%, rgb(92 108 246 / 0.16), transparent 62%), radial-gradient(760px 420px at 8% 110%, rgb(249 115 22 / 0.08), transparent 60%)",
        }}
      />
      <EmberParticles count={10} maxOpacity={0.22} color="#fb923c" glow={2} />

      <DashboardSidebar />
      <main className="relative z-10 flex-1 min-w-0 overflow-y-auto rv-scroll pt-14 md:pt-0 md:pr-9">
        {/* key: re-monta con animación al cambiar de sección */}
        <div key={current?.title} className="min-h-full flex flex-col rv-fade-in">
          <DashboardComponent />
        </div>
      </main>
      {/* asistente global "Registrar vehículo" (se abre desde el menú, tablero, etc.) */}
      <RegistrarVehiculo />
      {/* asistente con IA (consultas y acciones con confirmación): solo superadmin */}
      {esSuperadmin && <AsistenteChat />}
      {/* botón "?", manual por sección y recorridos guiados */}
      <Ayuda />
    </div>
  );
}
