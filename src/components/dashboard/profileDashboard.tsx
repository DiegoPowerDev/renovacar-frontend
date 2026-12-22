"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
} from "firebase/auth";
import { doc, serverTimestamp, updateDoc } from "firebase/firestore";
import { Check, KeyRound, Loader2, LogOut, Save, ShieldCheck, User } from "lucide-react";
import { db } from "@/firebase/config";
import { auditar, cambio } from "@/lib/auditoria";
import { useAuthStore } from "@/stores/useAuthStore";
import { ALL_PERMISSIONS, ALL_ROLES, PERMISSION_LABEL, ROLE_INFO, permsFromRoles } from "@/lib/roles";
import { btnDanger, btnGhost, btnPrimary, inputCls, stagger } from "@/components/kit";
import { cn } from "@/lib/utils";

function Msg({ m }: { m: { ok: boolean; text: string } | null }) {
  if (!m) return null;
  return (
    <p
      className={cn(
        "text-xs rounded-lg px-3 py-2 border rv-pop",
        m.ok ? "text-emerald-200 bg-emerald-500/10 border-emerald-500/25" : "text-rose-200 bg-rose-500/10 border-rose-500/25",
      )}
    >
      {m.text}
    </p>
  );
}

export default function ProfileDashboard() {
  const router = useRouter();
  const profile = useAuthStore((s) => s.profile);
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);

  const [nombre, setNombre] = useState(profile?.nombre || "");
  const [savingNombre, setSavingNombre] = useState(false);
  const [msgNombre, setMsgNombre] = useState<{ ok: boolean; text: string } | null>(null);

  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [repetir, setRepetir] = useState("");
  const [savingPass, setSavingPass] = useState(false);
  const [msgPass, setMsgPass] = useState<{ ok: boolean; text: string } | null>(null);

  if (!profile || !user) {
    return <div className="flex-1 flex items-center justify-center text-white/65 text-sm">Cargando perfil…</div>;
  }

  const rolPrincipal = ALL_ROLES.find((r) => profile.roles.includes(r)) ?? "viewer";
  const color = ROLE_INFO[rolPrincipal].hex;
  const perms = permsFromRoles(profile.roles);
  const iniciales = (profile.nombre || profile.email)
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();

  const guardarNombre = async () => {
    if (!nombre.trim()) return setMsgNombre({ ok: false, text: "El nombre no puede estar vacío" });
    try {
      setSavingNombre(true);
      setMsgNombre(null);
      // El perfil se actualiza solo (escucha en tiempo real)
      const anterior = profile.nombre;
      await updateDoc(doc(db, "usuarios", user.uid), { nombre: nombre.trim(), actualizadoEn: serverTimestamp() });
      auditar({
        entidad: "USUARIO",
        accion: "EDITAR",
        entidadId: user.uid,
        titulo: `Cambió su propio nombre (${user.email})`,
        cambios: [cambio("Nombre", anterior, nombre.trim())].filter((c) => c.antes !== c.despues),
      });
      setMsgNombre({ ok: true, text: "Nombre actualizado" });
    } catch (err) {
      setMsgNombre({ ok: false, text: err instanceof Error ? err.message : "No se pudo guardar" });
    } finally {
      setSavingNombre(false);
    }
  };

  const cambiarPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (nueva.length < 6) return setMsgPass({ ok: false, text: "La nueva contraseña debe tener al menos 6 caracteres" });
    if (nueva !== repetir) return setMsgPass({ ok: false, text: "Las contraseñas no coinciden" });
    try {
      setSavingPass(true);
      setMsgPass(null);
      // Firebase exige volver a autenticarse para cambiar la contraseña
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email || profile.email, actual));
      await updatePassword(user, nueva);
      setActual("");
      setNueva("");
      setRepetir("");
      setMsgPass({ ok: true, text: "Contraseña actualizada" });
    } catch (err) {
      const code = (err as { code?: string }).code;
      setMsgPass({
        ok: false,
        text:
          code === "auth/invalid-credential" || code === "auth/wrong-password"
            ? "La contraseña actual no es correcta"
            : code === "auth/too-many-requests"
              ? "Demasiados intentos. Espera unos minutos."
              : "No se pudo cambiar la contraseña",
      });
    } finally {
      setSavingPass(false);
    }
  };

  return (
    <div className="flex flex-col gap-5 p-4 md:p-6 max-w-5xl w-full">
      {/* Cabecera */}
      <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.05] p-6 flex flex-col sm:flex-row sm:items-center gap-5 rv-fade-up">
        <div aria-hidden className="absolute inset-0" style={{ background: `radial-gradient(500px 200px at 0% 0%, ${color}22, transparent 70%)` }} />
        <div
          className="relative size-20 rounded-2xl flex items-center justify-center text-2xl font-semibold border rv-pop"
          style={{ color, borderColor: `${color}66`, backgroundColor: `${color}1f` }}
        >
          {iniciales}
        </div>
        <div className="relative min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight truncate">{profile.nombre}</h1>
          <p className="text-sm text-white/65 truncate">{profile.email}</p>
          <div className="flex flex-wrap gap-1.5 mt-3">
            {profile.roles.map((r) => (
              <span
                key={r}
                className="text-[11px] font-medium px-2.5 py-1 rounded-md border"
                style={{ color: ROLE_INFO[r].hex, borderColor: `${ROLE_INFO[r].hex}55`, backgroundColor: `${ROLE_INFO[r].hex}14` }}
                title={ROLE_INFO[r].desc}
              >
                {ROLE_INFO[r].label}
              </span>
            ))}
          </div>
        </div>
        <button
          type="button"
          className={cn(btnDanger, "relative self-start sm:self-center")}
          onClick={async () => {
            await logout();
            router.replace("/login");
          }}
        >
          <LogOut size={15} /> Cerrar sesión
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Datos */}
        <section className="rounded-2xl border border-white/10 bg-white/[0.05] p-5 flex flex-col gap-4 rv-fade-up" style={stagger(1, 80)}>
          <p className="text-sm font-medium flex items-center gap-2">
            <User size={15} className="text-white/65" /> Mis datos
          </p>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-white/65">Nombre visible</span>
            <input className={inputCls} value={nombre} onChange={(e) => setNombre(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-white/65">Correo de acceso</span>
            <input className={cn(inputCls, "opacity-60")} value={profile.email} disabled />
            <span className="text-[10px] text-white/55">Para cambiarlo, pídeselo a un superadmin.</span>
          </label>
          {profile.creadoEn && (
            <p className="text-[11px] text-white/55">Cuenta creada el {format(profile.creadoEn, "dd/MM/yyyy")}</p>
          )}
          <Msg m={msgNombre} />
          <div className="flex justify-end mt-auto">
            <button
              type="button"
              className={btnPrimary}
              onClick={guardarNombre}
              disabled={savingNombre || !nombre.trim() || nombre.trim() === profile.nombre}
            >
              {savingNombre ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Guardar
            </button>
          </div>
        </section>

        {/* Contraseña */}
        <form onSubmit={cambiarPassword} className="rounded-2xl border border-white/10 bg-white/[0.05] p-5 flex flex-col gap-4 rv-fade-up" style={stagger(2, 80)}>
          <p className="text-sm font-medium flex items-center gap-2">
            <KeyRound size={15} className="text-white/65" /> Cambiar contraseña
          </p>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-white/65">Contraseña actual</span>
            <input className={inputCls} type="password" autoComplete="current-password" value={actual} onChange={(e) => setActual(e.target.value)} />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-white/65">Nueva</span>
              <input className={inputCls} type="password" autoComplete="new-password" value={nueva} onChange={(e) => setNueva(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-white/65">Repetir nueva</span>
              <input className={inputCls} type="password" autoComplete="new-password" value={repetir} onChange={(e) => setRepetir(e.target.value)} />
            </label>
          </div>
          <Msg m={msgPass} />
          <div className="flex justify-end mt-auto">
            <button type="submit" className={btnGhost} disabled={savingPass || !actual || !nueva || !repetir}>
              {savingPass ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />} Actualizar contraseña
            </button>
          </div>
        </form>
      </div>

      {/* Permisos */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.05] p-5 rv-fade-up" style={stagger(3, 80)}>
        <p className="text-sm font-medium flex items-center gap-2 mb-4">
          <ShieldCheck size={15} className="text-white/65" /> Lo que puedes hacer
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {ALL_PERMISSIONS.map((p, i) => {
            const tiene = perms.has(p);
            return (
              <div
                key={p}
                className={cn(
                  "flex items-center gap-2 text-xs rounded-lg px-3 py-2 border rv-fade-up",
                  tiene ? "border-emerald-500/20 bg-emerald-500/[0.06] text-white/85" : "border-white/[0.08] text-white/40",
                )}
                style={stagger(i, 20)}
              >
                <span
                  className={cn(
                    "size-4 rounded-full flex items-center justify-center shrink-0",
                    tiene ? "bg-brand-600 text-white" : "bg-white/[0.07]",
                  )}
                >
                  {tiene && <Check size={10} strokeWidth={3} />}
                </span>
                {PERMISSION_LABEL[p]}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
