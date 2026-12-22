"use client";

import { useEffect, useMemo } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { CarFront, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Plus, X } from "lucide-react";
import { useRegistroStore } from "@/stores/useRegistroStore";
import { cn } from "@/lib/utils";
import { useDashboardStore } from "@/stores/dashboardStore";
import { screens, type GrupoMenu, type Screens } from "@/content/screens";
import { useAuthStore } from "@/stores/useAuthStore";
import { useOrdenesStore } from "@/stores/useOrdenesStore";
import { useAlmacenStore, nivelStock } from "@/stores/useAlmacenStore";
import { puedeActuar } from "@/lib/flujo";
import { ALL_ROLES, ROLE_INFO } from "@/lib/roles";

const GRUPOS: GrupoMenu[] = ["Operación", "Gestión", "Cuenta"];

function Logo({ compact }: { compact: boolean }) {
  return (
    <div className={cn("flex items-center min-w-0", compact && "justify-center")}>
      {compact ? (
        <div className="size-9 rounded-lg bg-white overflow-hidden shrink-0" title="Renova Car">
          <Image src="/logo.webp" width={122} height={36} alt="Renova Car" className="h-9 w-auto max-w-none object-cover object-left" priority />
        </div>
      ) : (
        <div className="h-10 rounded-lg bg-white px-2 flex items-center shrink-0">
          <Image src="/logo.webp" width={122} height={36} alt="Renova Car" className="h-8 w-auto object-contain" priority />
        </div>
      )}
    </div>
  )
}


export default function DashboardSidebar() {
  const router = useRouter();
  const { setSection, section, open, setOpen } = useDashboardStore();
  const mobileOpen = useDashboardStore((s) => s.mobileOpen);
  const setMobileOpen = useDashboardStore((s) => s.setMobileOpen);
  const can = useAuthStore((s) => s.can);
  const profile = useAuthStore((s) => s.profile);
  const logout = useAuthStore((s) => s.logout);
  const abrirRegistro = useRegistroStore((s) => s.abrir);

  // Contadores en vivo
  const ordenes = useOrdenesStore((s) => s.ordenes);
  const materiales = useAlmacenStore((s) => s.materiales);
  const badges = useMemo<Record<string, { n: number; cls: string; title: string }>>(
    () => ({
      tablero: {
        n: ordenes.filter((o) => puedeActuar(o, can)).length,
        cls: "bg-brand-600 text-white",
        title: "Pasos que puedes aprobar",
      },
      "almacén": {
        n: materiales.filter((m) => m.activo && nivelStock(m) !== "OK").length,
        cls: "bg-orange-500 text-black",
        title: "Materiales por reponer",
      },
    }),
    [ordenes, materiales, can],
  );

  const visibles = screens.filter((s) => s.enable && (!s.permission || can(s.permission)));

  useEffect(() => {
    setMobileOpen(false);
  }, [section, setMobileOpen]);

  const handleLogout = async () => {
    await logout();
    router.replace("/login");
  };

  const rolPrincipal = ALL_ROLES.find((r) => profile?.roles.includes(r)) ?? "viewer";
  const rolInfo = ROLE_INFO[rolPrincipal];
  const iniciales = (profile?.nombre || profile?.email || "?")
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();

  const renderItem = (item: Screens, compact: boolean) => {
    const key = item.title.toLowerCase();
    const active = section === key;
    const badge = badges[key];
    return (
      <button
        key={item.title}
        type="button"
        onClick={() => setSection(item.title)}
        title={compact ? item.title : undefined}
        className={cn(
          "group relative w-full flex items-center gap-3 rounded-lg h-9 text-[13px] transition-colors",
          compact ? "justify-center px-0" : "px-3",
          active ? "bg-brand-500/15 text-white font-medium" : "text-white/75 hover:bg-white/[0.06] hover:text-white",
        )}
      >
        {/* indicador del ítem activo */}
        <span
          className={cn(
            "absolute left-0 top-1/2 -translate-y-1/2 w-[3px] rounded-r-full bg-brand-400 transition-all duration-300",
            active ? "h-5 opacity-100" : "h-0 opacity-0",
          )}
        />
        <span className="relative shrink-0">
          <item.icon size={18} className={cn("transition-colors", active ? "text-brand-300" : "group-hover:text-white")} />
          {compact && badge && badge.n > 0 && (
            <span className={cn("absolute -top-1 -right-1.5 size-2 rounded-full ring-2 ring-zinc-950 rv-pop", badge.cls)} />
          )}
        </span>
        {!compact && <span className="truncate flex-1 text-left">{item.title}</span>}
        {!compact && badge && badge.n > 0 && (
          <span
            key={badge.n}
            title={badge.title}
            className={cn("min-w-5 h-5 px-1.5 rounded-full text-[10px] font-semibold flex items-center justify-center tabular-nums rv-pop", badge.cls)}
          >
            {badge.n}
          </span>
        )}
      </button>
    );
  };

  const puedeRegistrar = can("ordenes.write");
  const renderRegistrar = (compact: boolean) =>
    puedeRegistrar && (
      <div data-tour="registrar" className={cn("px-3 pb-2", compact && "flex justify-center")}>
        <button
          type="button"
          onClick={() => {
            setMobileOpen(false);
            abrirRegistro();
          }}
          title="Registrar vehículo"
          className={cn(
            "group relative overflow-hidden flex items-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-400 text-zinc-950 font-semibold text-[13px] shadow-lg shadow-orange-500/20 transition hover:brightness-110 active:scale-[0.98]",
            compact ? "size-10 justify-center" : "w-full h-10 px-3",
          )}
        >
          <span className="relative flex items-center justify-center">
            <CarFront size={17} />
            <Plus size={10} strokeWidth={3.5} className="absolute -top-1 -right-1.5 bg-zinc-950 text-amber-300 rounded-full" />
          </span>
          {!compact && <span>Registrar vehículo</span>}
          {/* destello que recorre el botón */}
          <span aria-hidden className="absolute inset-y-0 -left-1/2 w-1/2 bg-white/25 skew-x-[-20deg] opacity-0 group-hover:opacity-100 group-hover:translate-x-[300%] transition-[transform,opacity] duration-700" />
        </button>
      </div>
    );

  const renderNav = (compact: boolean) => (
    <nav data-tour="nav" className="flex flex-col gap-5 w-full px-3 py-2">
      {GRUPOS.map((g) => {
        const items = visibles.filter((s) => s.grupo === g);
        if (!items.length) return null;
        return (
          <div key={g} className="flex flex-col gap-0.5">
            {compact ? (
              <div className="h-px bg-white/[0.07] mx-2 mb-2" />
            ) : (
              <p className="px-3 pb-1.5 text-[10px] font-medium uppercase tracking-[0.12em] text-white/50">{g}</p>
            )}
            {items.map((item) => renderItem(item, compact))}
          </div>
        );
      })}
    </nav>
  );

  const renderUser = (compact: boolean) => (
    <div data-tour="usuario" className={cn("flex items-center gap-3 rounded-xl p-2", !compact && "bg-white/[0.05] border border-white/[0.08]")}>
      <button
        type="button"
        onClick={() => setSection("Perfil")}
        title="Mi perfil"
        className="size-9 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 border transition hover:brightness-125"
        style={{ color: rolInfo.hex, borderColor: `${rolInfo.hex}66`, backgroundColor: `${rolInfo.hex}1f` }}
      >
        {iniciales}
      </button>
      {!compact && (
        <>
          <button type="button" onClick={() => setSection("Perfil")} className="min-w-0 flex-1 text-left">
            <p className="text-[13px] text-white truncate leading-tight">{profile?.nombre || profile?.email}</p>
            <p className="text-[11px] truncate" style={{ color: rolInfo.hex }}>
              {rolInfo.label}
              {profile && profile.roles.length > 1 ? ` +${profile.roles.length - 1}` : ""}
            </p>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            title="Cerrar sesión"
            className="p-2 rounded-lg text-white/60 hover:text-rose-300 hover:bg-rose-500/10 transition-colors"
          >
            <LogOut size={16} />
          </button>
        </>
      )}
    </div>
  );

  return (
    <>
      {/* ========== ESCRITORIO ========== */}
      <aside
        className={cn(
          "relative z-20 hidden md:flex flex-col h-full shrink-0 border-r border-white/[0.08] bg-[#0e1426] transition-[width] duration-300 ease-out",
          open ? "w-60" : "w-[68px]",
        )}
      >
        <div className={cn("flex items-center h-16 shrink-0", open ? "px-4 justify-between" : "justify-center")}>
          <Logo compact={!open} />
          {open && (
            <button
              type="button"
              onClick={() => setOpen(false)}
              title="Contraer menú"
              className="p-1.5 rounded-md text-white/55 hover:text-white hover:bg-white/[0.07] transition-colors"
            >
              <PanelLeftClose size={16} />
            </button>
          )}
        </div>

        {!open && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            title="Expandir menú"
            className="mx-auto mb-2 p-1.5 rounded-md text-white/55 hover:text-white hover:bg-white/[0.07] transition-colors"
          >
            <PanelLeftOpen size={16} />
          </button>
        )}

        {renderRegistrar(!open)}
        <div className="flex-1 overflow-y-auto rv-scroll py-1">{renderNav(!open)}</div>

        <div className="p-3 border-t border-white/[0.09] shrink-0">{renderUser(!open)}</div>
      </aside>

      {/* ========== MÓVIL: barra superior ========== */}
      <div className="md:hidden fixed top-0 inset-x-0 z-40 h-14 flex items-center justify-between px-3 border-b border-white/[0.08] bg-[#0e1426]">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="p-2 rounded-lg text-white/85 hover:bg-white/10"
          aria-label="Abrir menú"
          data-tour="menu-movil"
        >
          <Menu size={22} />
        </button>
        <Logo compact={false} />
        <div className="w-10" />
      </div>

      {/* ========== MÓVIL: cajón ========== */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <button
            type="button"
            className="absolute inset-0 bg-black/70 rv-fade-in"
            onClick={() => setMobileOpen(false)}
            aria-label="Cerrar menú"
          />
          <div className="relative z-10 flex flex-col w-[min(86%,300px)] h-full bg-[#0e1426] border-r border-white/10 shadow-2xl animate-in slide-in-from-left duration-200">
            <div className="flex items-center justify-between h-16 px-4 border-b border-white/[0.09]">
              <Logo compact={false} />
              <button type="button" onClick={() => setMobileOpen(false)} className="p-2 rounded-lg text-white/75 hover:bg-white/10" aria-label="Cerrar">
                <X size={20} />
              </button>
            </div>
            <div className="pt-3">{renderRegistrar(false)}</div>
            <div className="flex-1 overflow-y-auto py-3">{renderNav(false)}</div>
            <div className="p-3 border-t border-white/[0.09]">{renderUser(false)}</div>
          </div>
        </div>
      )}
    </>
  );
}
