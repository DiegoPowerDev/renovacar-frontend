"use client";

// Panel de Superadmin: cuentas, roles, accesos y auditoría.
import { useEffect, useMemo, useState } from "react";
import { formatDistanceToNow, format } from "date-fns";
import { es } from "date-fns/locale";
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  History,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  ShieldUser,
  Trash2,
  TriangleAlert,
  UserCheck,
  UserMinus,
  UserPlus,
  UserX,
  Users,
  Wand2,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  ALL_PERMISSIONS,
  ALL_ROLES,
  PERMISSION_LABEL,
  ROLE_INFO,
  ROLE_PERMS,
  permsFromRoles,
  type AppRole,
  type GrupoRol,
} from "@/lib/roles";
import {
  useUsersAdminStore,
  type AccionAuditoria,
  type CuentaAdmin,
} from "@/stores/useUsersAdminStore";
import { useAuthStore } from "@/stores/useAuthStore";
import {
  Empty,
  KpiTile,
  SidePanel,
  btnDanger,
  btnGhost,
  btnPrimary,
  inputCls,
  selectCls,
  stagger,
} from "@/components/kit";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const GRUPOS: GrupoRol[] = ["Gestión", "Oficina", "Taller", "Almacén", "Lectura"];

const hace = (d: Date | null) =>
  d ? formatDistanceToNow(d, { addSuffix: true, locale: es }) : "Nunca";

function generarPassword(len = 10) {
  // sin caracteres ambiguos (0/O, 1/l/I)
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  const arr = new Uint32Array(len);
  crypto.getRandomValues(arr);
  return Array.from(arr, (n) => chars[n % chars.length]).join("");
}

function iniciales(nombre: string, email: string) {
  const base = nombre.trim() || email;
  const parts = base.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

/** Rol más alto (para el color del avatar) */
function rolPrincipal(roles: AppRole[]): AppRole {
  return ALL_ROLES.find((r) => roles.includes(r)) ?? "viewer";
}

// ---------------------------------------------------------------
function Avatar({ c, size = 40 }: { c: Pick<CuentaAdmin, "nombre" | "email" | "roles" | "activo">; size?: number }) {
  const hex = ROLE_INFO[rolPrincipal(c.roles)].hex;
  return (
    <div
      className={cn("rounded-full flex items-center justify-center font-semibold shrink-0 border", !c.activo && "grayscale opacity-50")}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.36,
        color: hex,
        borderColor: `${hex}66`,
        backgroundColor: `${hex}1f`,
      }}
    >
      {iniciales(c.nombre, c.email)}
    </div>
  );
}

function RolBadge({ rol, className }: { rol: AppRole; className?: string }) {
  const i = ROLE_INFO[rol];
  return (
    <span
      className={cn("inline-flex items-center text-[10px] font-medium px-2 py-0.5 rounded-md border", className)}
      style={{ color: i.hex, borderColor: `${i.hex}55`, backgroundColor: `${i.hex}14` }}
    >
      {i.label}
    </span>
  );
}

/** Interruptor on/off */
function Switch({
  on,
  onChange,
  disabled,
  title,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      title={title}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 rounded-full border transition-colors duration-200 disabled:opacity-40 disabled:cursor-not-allowed",
        on ? "bg-brand-600 border-brand-400" : "bg-white/10 border-white/15",
      )}
    >
      <span
        className="absolute top-0.5 left-0.5 size-[18px] rounded-full bg-white shadow transition-transform duration-200"
        style={{ transform: on ? "translateX(20px)" : "translateX(0)" }}
      />
    </button>
  );
}

// ---------------------------------------------------------------
// Selector de roles agrupado, con vista previa de permisos
// ---------------------------------------------------------------
function RolesPicker({
  value,
  onChange,
  original,
  disabledRoles = [],
}: {
  value: AppRole[];
  onChange: (r: AppRole[]) => void;
  /** roles antes de editar (para resaltar cambios) */
  original?: AppRole[];
  disabledRoles?: AppRole[];
}) {
  const toggle = (r: AppRole) => {
    const next = value.includes(r) ? value.filter((x) => x !== r) : [...value, r];
    onChange(next.length ? next : ["viewer"]);
  };
  const perms = permsFromRoles(value);
  const permsAntes = original ? permsFromRoles(original) : null;

  return (
    <div className="flex flex-col gap-3">
      {GRUPOS.map((g) => (
        <div key={g}>
          <p className="text-[10px] uppercase tracking-wider text-white/55 mb-1.5">{g}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {ALL_ROLES.filter((r) => ROLE_INFO[r].grupo === g).map((r) => {
              const i = ROLE_INFO[r];
              const on = value.includes(r);
              const cambio = original && original.includes(r) !== on;
              const dis = disabledRoles.includes(r);
              return (
                <button
                  key={r}
                  type="button"
                  disabled={dis}
                  onClick={() => toggle(r)}
                  className={cn(
                    "relative text-left rounded-xl border px-3 py-2 transition active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed",
                    on ? "bg-white/[0.06]" : "border-white/10 hover:bg-white/[0.06]",
                  )}
                  style={on ? { borderColor: `${i.hex}80` } : undefined}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={cn("size-4 rounded-md border flex items-center justify-center shrink-0 transition-colors")}
                      style={on ? { backgroundColor: i.hex, borderColor: i.hex } : { borderColor: "rgb(255 255 255 / 0.25)" }}
                    >
                      {on && <Check size={11} strokeWidth={3} className="text-black rv-pop" />}
                    </span>
                    <span className="text-sm text-white">{i.label}</span>
                    {cambio && (
                      <span className={cn("ml-auto text-[9px] px-1.5 rounded", on ? "bg-emerald-500/20 text-emerald-300" : "bg-rose-500/20 text-rose-300")}>
                        {on ? "nuevo" : "quitado"}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-white/60 mt-0.5 pl-6">{i.desc}</p>
                </button>
              );
            })}
          </div>
        </div>
      ))}

      <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
        <p className="text-[10px] uppercase tracking-wider text-white/55 mb-2">Podrá…</p>
        <div className="flex flex-wrap gap-1">
          {ALL_PERMISSIONS.map((p) => {
            const tiene = perms.has(p);
            const antes = permsAntes?.has(p);
            const gana = permsAntes && tiene && !antes;
            const pierde = permsAntes && !tiene && antes;
            if (!tiene && !pierde) return null;
            return (
              <span
                key={p}
                className={cn(
                  "text-[10px] px-1.5 py-0.5 rounded border",
                  gana
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : pierde
                      ? "bg-rose-500/10 text-rose-300/80 border-rose-500/25 line-through"
                      : "bg-white/[0.07] text-white/75 border-white/10",
                )}
              >
                {PERMISSION_LABEL[p]}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------
// Campo de contraseña con generar / mostrar / copiar
// ---------------------------------------------------------------
function PasswordField({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const [ver, setVer] = useState(false);
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="flex gap-1.5">
      <div className="relative flex-1">
        <input
          className={cn(inputCls, "pr-9 font-mono")}
          type={ver ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder ?? "Mínimo 6 caracteres"}
          autoComplete="new-password"
        />
        <button
          type="button"
          onClick={() => setVer((v) => !v)}
          className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-white/60 hover:text-white"
          aria-label={ver ? "Ocultar" : "Mostrar"}
        >
          {ver ? <EyeOff size={15} /> : <Eye size={15} />}
        </button>
      </div>
      <button
        type="button"
        className={cn(btnGhost, "px-2.5")}
        title="Generar contraseña segura"
        onClick={() => {
          onChange(generarPassword());
          setVer(true);
        }}
      >
        <Wand2 size={15} />
      </button>
      <button
        type="button"
        className={cn(btnGhost, "px-2.5")}
        title="Copiar"
        disabled={!value}
        onClick={async () => {
          await navigator.clipboard.writeText(value);
          setCopiado(true);
          setTimeout(() => setCopiado(false), 1500);
        }}
      >
        {copiado ? <Check size={15} className="text-emerald-300" /> : <Copy size={15} />}
      </button>
    </div>
  );
}

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] text-white/65">{label}</span>
      {children}
      {hint && <span className="text-[10px] text-white/55">{hint}</span>}
    </label>
  );
}

// ---------------------------------------------------------------
// Crear cuenta
// ---------------------------------------------------------------
function CrearCuentaDialog({ onClose }: { onClose: () => void }) {
  const createUser = useUsersAdminStore((s) => s.createUser);
  const [nombre, setNombre] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState(() => generarPassword());
  const [roles, setRoles] = useState<AppRole[]>(["viewer"]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [creada, setCreada] = useState<{ email: string; password: string } | null>(null);
  const [copiado, setCopiado] = useState(false);

  const crear = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setBusy(true);
      setError("");
      await createUser({ nombre, email, password, roles });
      setCreada({ email: email.trim().toLowerCase(), password });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo crear la cuenta");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="bg-zinc-950 border border-white/10 text-white sm:max-w-2xl top-6 max-h-[92vh] overflow-y-auto rv-scroll">
        {creada ? (
          <div className="flex flex-col items-center text-center gap-4 py-4 rv-pop">
            <div className="size-14 rounded-full bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center">
              <Check size={28} className="text-emerald-300" />
            </div>
            <div>
              <p className="text-lg font-semibold">Cuenta creada</p>
              <p className="text-sm text-white/65">Comparte estos datos de acceso. La contraseña no se volverá a mostrar.</p>
            </div>
            <div className="w-full max-w-sm rounded-xl border border-white/10 bg-white/[0.06] p-4 text-left font-mono text-sm">
              <p><span className="text-white/60">Correo:</span> {creada.email}</p>
              <p className="mt-1"><span className="text-white/60">Clave:</span> {creada.password}</p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                className={btnGhost}
                onClick={async () => {
                  await navigator.clipboard.writeText(`Correo: ${creada.email}\nContraseña: ${creada.password}`);
                  setCopiado(true);
                }}
              >
                {copiado ? <Check size={15} className="text-emerald-300" /> : <Copy size={15} />} Copiar accesos
              </button>
              <button type="button" className={btnPrimary} onClick={onClose}>
                Listo
              </button>
            </div>
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <UserPlus size={18} className="text-emerald-400" /> Nueva cuenta
              </DialogTitle>
              <DialogDescription className="text-white/65">
                La persona podrá ingresar de inmediato con su correo y esta contraseña.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={crear} className="flex flex-col gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Nombre *">
                  <input className={inputCls} value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej. Juan Pérez" autoFocus />
                </Field>
                <Field label="Correo *">
                  <input className={inputCls} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="juan@renovacar.pe" />
                </Field>
              </div>
              <Field label="Contraseña inicial *" hint="Se generó una segura; puedes cambiarla.">
                <PasswordField value={password} onChange={setPassword} />
              </Field>
              <div>
                <p className="text-[11px] text-white/65 mb-2">Roles</p>
                <RolesPicker value={roles} onChange={setRoles} />
              </div>
              {error && <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-lg px-3 py-2 rv-pop">{error}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" className={btnGhost} onClick={onClose}>
                  Cancelar
                </button>
                <button type="submit" className={btnPrimary} disabled={busy || !nombre.trim() || !email.trim() || password.length < 6}>
                  {busy ? <Loader2 size={15} className="animate-spin" /> : <UserPlus size={15} />} Crear cuenta
                </button>
              </div>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------
// Panel de edición
// ---------------------------------------------------------------
function EditarCuentaPanel({ cuenta, esYo, onClose }: { cuenta: CuentaAdmin; esYo: boolean; onClose: () => void }) {
  const { updateUser, deleteUser } = useUsersAdminStore();
  const [nombre, setNombre] = useState(cuenta.nombre);
  const [email, setEmail] = useState(cuenta.email);
  const [roles, setRoles] = useState<AppRole[]>(cuenta.roles);
  const [password, setPassword] = useState("");
  const [confirmEmail, setConfirmEmail] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const run = async (key: string, fn: () => Promise<void>, ok: string) => {
    try {
      setBusy(key);
      setMsg(null);
      await fn();
      setMsg({ ok: true, text: ok });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "No se pudo guardar" });
    } finally {
      setBusy(null);
    }
  };

  const datosCambiados = nombre.trim() !== cuenta.nombre || email.trim().toLowerCase() !== cuenta.email;
  const rolesCambiados = JSON.stringify([...roles].sort()) !== JSON.stringify([...cuenta.roles].sort());

  return (
    <div className="flex flex-col">
      <header className="sticky top-0 z-10 bg-zinc-950 border-b border-white/10 px-5 py-4 flex items-center gap-3">
        <Avatar c={cuenta} size={48} />
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold text-white truncate flex items-center gap-2">
            {cuenta.nombre || "Sin nombre"}
            {esYo && <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300">Tú</span>}
          </p>
          <p className="text-xs text-white/65 truncate">{cuenta.email}</p>
          <p className="text-[10px] text-white/55 mt-0.5">
            Último acceso {hace(cuenta.ultimoAcceso)} · creada {cuenta.creadoEn ? format(cuenta.creadoEn, "dd/MM/yyyy") : "—"}
          </p>
        </div>
        <button type="button" onClick={onClose} className="p-2 rounded-lg text-white/75 hover:bg-white/10 hover:text-white" aria-label="Cerrar">
          <X size={18} />
        </button>
      </header>

      <div className="p-5 flex flex-col gap-6">
        {msg && (
          <p className={cn("text-xs rounded-lg px-3 py-2 border rv-pop", msg.ok ? "text-emerald-200 bg-emerald-500/10 border-emerald-500/25" : "text-rose-200 bg-rose-500/10 border-rose-500/25")}>
            {msg.text}
          </p>
        )}

        {/* Estado */}
        <section className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.05] p-4 rv-fade-up">
          <div>
            <p className="text-sm text-white font-medium">{cuenta.activo ? "Cuenta activa" : "Cuenta desactivada"}</p>
            <p className="text-[11px] text-white/60">
              {cuenta.activo ? "Puede iniciar sesión." : "No puede iniciar sesión; sus sesiones se cerraron."}
            </p>
          </div>
          <Switch
            on={cuenta.activo}
            disabled={esYo || !!busy}
            title={esYo ? "No puedes desactivar tu propia cuenta" : undefined}
            onChange={(v) =>
              run("activo", () => updateUser(cuenta.uid, { activo: v }), v ? "Cuenta activada" : "Cuenta desactivada y sesiones cerradas")
            }
          />
        </section>

        {/* Datos */}
        <section className="flex flex-col gap-3 rv-fade-up" style={stagger(1, 60)}>
          <p className="text-xs uppercase tracking-wider text-white/60">Datos</p>
          <Field label="Nombre">
            <input className={inputCls} value={nombre} onChange={(e) => setNombre(e.target.value)} />
          </Field>
          <Field label="Correo de acceso" hint="Cambiarlo modifica el usuario con el que inicia sesión.">
            <input className={inputCls} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <div className="flex justify-end">
            <button
              type="button"
              className={btnPrimary}
              disabled={!datosCambiados || !!busy}
              onClick={() =>
                run(
                  "datos",
                  () =>
                    updateUser(cuenta.uid, {
                      ...(nombre.trim() !== cuenta.nombre ? { nombre: nombre.trim() } : {}),
                      ...(email.trim().toLowerCase() !== cuenta.email ? { email: email.trim().toLowerCase() } : {}),
                    }),
                  "Datos actualizados",
                )
              }
            >
              {busy === "datos" ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Guardar datos
            </button>
          </div>
        </section>

        {/* Roles */}
        <section className="flex flex-col gap-3 rv-fade-up" style={stagger(2, 60)}>
          <div className="flex items-center justify-between">
            <p className="text-xs uppercase tracking-wider text-white/60">Roles y permisos</p>
            {rolesCambiados && (
              <button type="button" className="text-[11px] text-white/65 hover:text-white" onClick={() => setRoles(cuenta.roles)}>
                Deshacer cambios
              </button>
            )}
          </div>
          <RolesPicker
            value={roles}
            onChange={setRoles}
            original={cuenta.roles}
            // no puedes quitarte superadmin a ti mismo
            disabledRoles={esYo ? ["superadmin"] : []}
          />
          <div className="flex justify-end">
            <button
              type="button"
              className={btnPrimary}
              disabled={!rolesCambiados || !!busy}
              onClick={() => run("roles", () => updateUser(cuenta.uid, { roles }), "Roles actualizados. Se aplican al instante.")}
            >
              {busy === "roles" ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />} Guardar roles
            </button>
          </div>
        </section>

        {/* Contraseña */}
        <section className="flex flex-col gap-3 rv-fade-up" style={stagger(3, 60)}>
          <p className="text-xs uppercase tracking-wider text-white/60">Restablecer contraseña</p>
          <PasswordField value={password} onChange={setPassword} placeholder="Nueva contraseña" />
          <div className="flex items-center justify-between gap-3">
            <p className="text-[10px] text-white/55">Cierra las sesiones abiertas de esa cuenta.</p>
            <button
              type="button"
              className={btnGhost}
              disabled={password.length < 6 || !!busy}
              onClick={() =>
                run(
                  "pass",
                  async () => {
                    await updateUser(cuenta.uid, { password });
                    setPassword("");
                  },
                  "Contraseña actualizada. Comparte la nueva clave con la persona.",
                )
              }
            >
              {busy === "pass" ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />} Cambiar contraseña
            </button>
          </div>
        </section>

        {/* Zona peligrosa */}
        {!esYo && (
          <section className="flex flex-col gap-3 rounded-xl border border-rose-500/25 bg-rose-500/[0.04] p-4 rv-fade-up" style={stagger(4, 60)}>
            <p className="text-sm text-rose-200 font-medium flex items-center gap-2">
              <TriangleAlert size={15} /> Eliminar cuenta
            </p>
            <p className="text-[11px] text-white/65">
              Borra el acceso y el perfil de forma permanente. Si solo quieres bloquear el ingreso, mejor desactívala.
            </p>
            <input
              className={inputCls}
              placeholder={`Escribe ${cuenta.email} para confirmar`}
              value={confirmEmail}
              onChange={(e) => setConfirmEmail(e.target.value)}
            />
            <div className="flex justify-end">
              <button
                type="button"
                className={btnDanger}
                disabled={confirmEmail.trim().toLowerCase() !== cuenta.email || !!busy}
                onClick={async () => {
                  try {
                    setBusy("del");
                    await deleteUser(cuenta.uid);
                    onClose();
                  } catch (err) {
                    setMsg({ ok: false, text: err instanceof Error ? err.message : "No se pudo eliminar" });
                    setBusy(null);
                  }
                }}
              >
                {busy === "del" ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />} Eliminar definitivamente
              </button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------
// Matriz de permisos
// ---------------------------------------------------------------
function MatrizPermisos() {
  const [hover, setHover] = useState<string | null>(null);
  return (
    <div className="rounded-2xl border border-white/10 overflow-x-auto rv-scroll rv-fade-up">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-white/10">
            <th className="sticky left-0 bg-zinc-950 text-left font-medium text-white/65 px-4 py-3 min-w-44">Rol</th>
            {ALL_PERMISSIONS.map((p) => (
              <th
                key={p}
                className={cn("px-1 py-3 font-normal text-white/65 transition-colors", hover === p && "text-white bg-white/[0.06]")}
              >
                <span className="block w-6 mx-auto whitespace-nowrap [writing-mode:vertical-rl] rotate-180 text-left">
                  {PERMISSION_LABEL[p]}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ALL_ROLES.map((r, i) => {
            const set = new Set(ROLE_PERMS[r]);
            const info = ROLE_INFO[r];
            return (
              <tr key={r} className="border-b border-white/[0.08] last:border-0 hover:bg-white/[0.05] rv-fade-up" style={stagger(i, 30)}>
                <td className="sticky left-0 bg-zinc-950 px-4 py-2.5">
                  <RolBadge rol={r} />
                  <p className="text-[10px] text-white/55 mt-1">{info.desc}</p>
                </td>
                {ALL_PERMISSIONS.map((p) => (
                  <td
                    key={p}
                    onMouseEnter={() => setHover(p)}
                    onMouseLeave={() => setHover(null)}
                    className={cn("text-center px-1 transition-colors", hover === p && "bg-white/[0.06]")}
                  >
                    {set.has(p) ? (
                      <span className="inline-block size-2.5 rounded-full" style={{ backgroundColor: info.hex }} />
                    ) : (
                      <span className="inline-block size-1 rounded-full bg-white/10" />
                    )}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------
// Historial
// ---------------------------------------------------------------
const ACCION_META: Record<AccionAuditoria, { label: string; hex: string; icon: typeof UserPlus }> = {
  CREAR: { label: "creó la cuenta", hex: "#10b981", icon: UserPlus },
  EDITAR: { label: "editó los datos de", hex: "#38bdf8", icon: Pencil },
  ROLES: { label: "cambió los roles de", hex: "#a78bfa", icon: ShieldCheck },
  ACTIVAR: { label: "activó a", hex: "#10b981", icon: UserCheck },
  DESACTIVAR: { label: "desactivó a", hex: "#fb923c", icon: UserMinus },
  PASSWORD: { label: "restableció la contraseña de", hex: "#fbbf24", icon: KeyRound },
  ELIMINAR: { label: "eliminó a", hex: "#f43f5e", icon: UserX },
};

function Historial() {
  const auditoria = useUsersAdminStore((s) => s.auditoria);
  if (!auditoria.length) {
    return <Empty icon={<History size={20} />} title="Sin cambios registrados" hint="Aquí verás quién creó, editó o eliminó cuentas." />;
  }
  return (
    <ol className="relative flex flex-col">
      {auditoria.map((a, i) => {
        const m = ACCION_META[a.accion] ?? ACCION_META.EDITAR;
        const Icon = m.icon;
        const antes = (a.detalle?.antes as AppRole[] | undefined) ?? null;
        const despues = (a.detalle?.despues as AppRole[] | undefined) ?? null;
        return (
          <li key={a.id} className="relative flex gap-3 pb-4 rv-fade-up" style={stagger(i, 25, 500)}>
            {i < auditoria.length - 1 && <span className="absolute left-[17px] top-9 bottom-0 w-px bg-white/10" />}
            <span className="size-9 rounded-xl flex items-center justify-center shrink-0" style={{ backgroundColor: `${m.hex}22`, color: m.hex }}>
              <Icon size={16} />
            </span>
            <div className="min-w-0 pt-1">
              <p className="text-sm text-white/85">
                <span className="text-white font-medium">{a.actorNombre}</span> {m.label}{" "}
                <span className="text-white">{a.objetivoEmail || a.objetivoUid}</span>
              </p>
              {antes && despues && (
                <div className="flex flex-wrap items-center gap-1 mt-1.5">
                  {antes.map((r) => (
                    <RolBadge key={`a-${r}`} rol={r} className={cn(!despues.includes(r) && "line-through opacity-60")} />
                  ))}
                  <span className="text-white/50 text-xs mx-1">→</span>
                  {despues.map((r) => (
                    <RolBadge key={`d-${r}`} rol={r} />
                  ))}
                </div>
              )}
              <p className="text-[10px] text-white/55 mt-1" title={a.fecha ? format(a.fecha, "dd/MM/yyyy HH:mm") : ""}>
                {hace(a.fecha)}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

// ---------------------------------------------------------------
// Pantalla
// ---------------------------------------------------------------
export default function UsersAdminDashboard() {
  const { users, loading, error, fetchUsers, fetchAuditoria, updateUser } = useUsersAdminStore();
  const can = useAuthStore((s) => s.can);
  const yo = useAuthStore((s) => s.profile?.uid);

  const [tab, setTab] = useState<"cuentas" | "matriz" | "historial">("cuentas");
  const [q, setQ] = useState("");
  const [rolFiltro, setRolFiltro] = useState<AppRole | "TODOS">("TODOS");
  const [estado, setEstado] = useState<"TODOS" | "ACTIVOS" | "INACTIVOS">("TODOS");
  const [crear, setCrear] = useState(false);
  const [editUid, setEditUid] = useState<string | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);
  const [rowError, setRowError] = useState("");

  const puede = can("users.manage");

  useEffect(() => {
    if (!puede) return;
    fetchUsers();
    fetchAuditoria();
  }, [puede, fetchUsers, fetchAuditoria]);

  const lista = useMemo(() => {
    const t = q.trim().toLowerCase();
    return users.filter(
      (u) =>
        (rolFiltro === "TODOS" || u.roles.includes(rolFiltro)) &&
        (estado === "TODOS" || (estado === "ACTIVOS" ? u.activo : !u.activo)) &&
        (!t || `${u.nombre} ${u.email}`.toLowerCase().includes(t)),
    );
  }, [users, q, rolFiltro, estado]);

  const editando = users.find((u) => u.uid === editUid) ?? null;

  if (!puede) {
    return (
      <div className="p-6">
        <Empty icon={<ShieldUser size={20} />} title="Acceso restringido" hint="Solo un superadmin puede gestionar cuentas." />
      </div>
    );
  }

  const activos = users.filter((u) => u.activo).length;
  const nuncaIngresaron = users.filter((u) => !u.ultimoAcceso).length;

  return (
    <div className="flex flex-col p-4 md:p-6 gap-5">
      {/* Cabecera */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 rv-fade-up">
        <div>
          <h1 className="text-xl font-semibold text-white flex items-center gap-2">
            <ShieldUser size={22} className="text-rose-400" /> Superadmin
          </h1>
          <p className="text-sm text-white/65">Cuentas, roles y accesos del sistema</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            className={btnGhost}
            onClick={() => {
              fetchUsers();
              fetchAuditoria();
            }}
            disabled={loading}
            title="Actualizar"
          >
            <RefreshCw size={15} className={cn(loading && "animate-spin")} />
          </button>
          <button type="button" className={btnPrimary} onClick={() => setCrear(true)}>
            <Plus size={15} /> Nueva cuenta
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiTile index={0} label="Cuentas" value={users.length} icon={<Users size={18} />} color="#38bdf8" />
        <KpiTile index={1} label="Activas" value={activos} icon={<UserCheck size={18} />} color="#10b981" onClick={() => { setTab("cuentas"); setEstado("ACTIVOS"); }} />
        <KpiTile
          index={2}
          label="Desactivadas"
          value={users.length - activos}
          icon={<UserMinus size={18} />}
          color="#fb923c"
          onClick={() => {
            setTab("cuentas");
            setEstado("INACTIVOS");
          }}
        />
        <KpiTile index={3} label="Nunca ingresaron" value={nuncaIngresaron} icon={<TriangleAlert size={18} />} color="#a78bfa" />
      </div>

      {error && <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-2">{error}</p>}

      {/* Tabs */}
      <div className="flex gap-1 border-b border-white/10">
        {(
          [
            { id: "cuentas", label: "Cuentas", icon: Users },
            { id: "matriz", label: "Matriz de permisos", icon: ShieldCheck },
            { id: "historial", label: "Historial", icon: History },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={cn("relative inline-flex items-center gap-2 px-4 h-10 text-sm transition-colors", tab === t.id ? "text-white" : "text-white/65 hover:text-white/85")}
          >
            <t.icon size={15} /> {t.label}
            {tab === t.id && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-rose-400 rv-grow-x" />}
          </button>
        ))}
      </div>

      {tab === "cuentas" && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/50" />
              <input className={cn(inputCls, "pl-8 w-64")} placeholder="Nombre o correo" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <select className={cn(selectCls, "w-48")} value={rolFiltro} onChange={(e) => setRolFiltro(e.target.value as AppRole | "TODOS")}>
              <option value="TODOS">Todos los roles</option>
              {ALL_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_INFO[r].label}
                </option>
              ))}
            </select>
            <div className="flex rounded-lg border border-white/10 bg-white/[0.07] p-0.5">
              {(["TODOS", "ACTIVOS", "INACTIVOS"] as const).map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => setEstado(e)}
                  className={cn("px-3 h-8 rounded-md text-xs transition-colors", estado === e ? "bg-white text-black font-medium" : "text-white/75 hover:text-white")}
                >
                  {e === "TODOS" ? "Todas" : e === "ACTIVOS" ? "Activas" : "Desactivadas"}
                </button>
              ))}
            </div>
          </div>

          {rowError && (
            <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-lg px-3 py-2 rv-pop">{rowError}</p>
          )}

          {loading && users.length === 0 ? (
            <div className="flex flex-col gap-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-16 rounded-2xl bg-white/[0.06] rv-breathe" />
              ))}
            </div>
          ) : lista.length === 0 ? (
            <Empty icon={<Users size={20} />} title="Sin cuentas que mostrar" hint="Prueba con otro filtro." />
          ) : (
            <div className="rounded-2xl border border-white/10 overflow-hidden">
              {lista.map((u, i) => {
                const esYo = u.uid === yo;
                return (
                  <div
                    key={u.uid}
                    className={cn(
                      "flex flex-col md:flex-row md:items-center gap-3 px-4 py-3 border-b border-white/[0.08] last:border-0 bg-white/[0.04] hover:bg-white/[0.05] transition-colors rv-fade-up",
                      !u.activo && "opacity-70",
                    )}
                    style={stagger(i, 30)}
                  >
                    <button type="button" onClick={() => setEditUid(u.uid)} className="flex items-center gap-3 min-w-0 flex-1 text-left group">
                      <Avatar c={u} />
                      <div className="min-w-0">
                        <p className="text-sm text-white font-medium truncate flex items-center gap-2 group-hover:text-emerald-300 transition-colors">
                          {u.nombre || "Sin nombre"}
                          {esYo && <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300">Tú</span>}
                          {u.sinPerfil && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300" title="Existe en Auth pero nunca se creó su perfil">
                              sin perfil
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-white/65 truncate">{u.email}</p>
                      </div>
                    </button>

                    <div className="flex flex-wrap gap-1 md:w-64">
                      {u.roles.map((r) => (
                        <RolBadge key={r} rol={r} />
                      ))}
                    </div>

                    <div className="md:w-32 text-[11px] text-white/65" title={u.ultimoAcceso ? format(u.ultimoAcceso, "dd/MM/yyyy HH:mm") : ""}>
                      <span className="md:hidden text-white/50">Último acceso: </span>
                      {hace(u.ultimoAcceso)}
                    </div>

                    <div className="flex items-center gap-2">
                      <Switch
                        on={u.activo}
                        disabled={esYo || toggling === u.uid}
                        title={esYo ? "No puedes desactivar tu propia cuenta" : u.activo ? "Desactivar" : "Activar"}
                        onChange={async (v) => {
                          try {
                            setToggling(u.uid);
                            setRowError("");
                            await updateUser(u.uid, { activo: v });
                          } catch (err) {
                            setRowError(err instanceof Error ? err.message : "No se pudo cambiar el estado");
                          } finally {
                            setToggling(null);
                          }
                        }}
                      />
                      <button type="button" className={cn(btnGhost, "h-8 px-2.5")} onClick={() => setEditUid(u.uid)} title="Editar">
                        <Pencil size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === "matriz" && <MatrizPermisos />}
      {tab === "historial" && <Historial />}

      {crear && <CrearCuentaDialog onClose={() => setCrear(false)} />}

      <SidePanel open={!!editando} onClose={() => setEditUid(null)}>
        {editando && <EditarCuentaPanel key={editando.uid} cuenta={editando} esYo={editando.uid === yo} onClose={() => setEditUid(null)} />}
      </SidePanel>
    </div>
  );
}
