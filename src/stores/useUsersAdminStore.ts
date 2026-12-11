// src/stores/useUsersAdminStore.ts
// Gestión de cuentas: TODO pasa por la API del servidor (Admin SDK),
// que valida que quien llama sea superadmin.
import { create } from "zustand";
import { auth } from "@/firebase/config";
import type { AppRole } from "@/lib/roles";

export type CuentaAdmin = {
  uid: string;
  email: string;
  nombre: string;
  roles: AppRole[];
  activo: boolean;
  /** existe en Auth pero no tiene documento en `usuarios` */
  sinPerfil: boolean;
  creadoEn: Date | null;
  ultimoAcceso: Date | null;
  ultimaActividad: Date | null;
};

export type AccionAuditoria =
  | "CREAR"
  | "EDITAR"
  | "ROLES"
  | "ACTIVAR"
  | "DESACTIVAR"
  | "PASSWORD"
  | "ELIMINAR";

export type RegistroAuditoria = {
  id: string;
  accion: AccionAuditoria;
  actorNombre: string | null;
  objetivoUid: string | null;
  objetivoEmail: string | null;
  detalle: Record<string, unknown> | null;
  fecha: Date | null;
};

export type CrearCuentaInput = {
  email: string;
  password: string;
  nombre: string;
  roles: AppRole[];
  activo?: boolean;
};

export type EditarCuentaInput = Partial<{
  nombre: string;
  email: string;
  password: string;
  roles: AppRole[];
  activo: boolean;
}>;

type State = {
  users: CuentaAdmin[];
  auditoria: RegistroAuditoria[];
  loading: boolean;
  error: string | null;
  fetchUsers: () => Promise<void>;
  fetchAuditoria: () => Promise<void>;
  createUser: (data: CrearCuentaInput) => Promise<CuentaAdmin>;
  updateUser: (uid: string, data: EditarCuentaInput) => Promise<void>;
  deleteUser: (uid: string) => Promise<void>;
};

const d = (v: unknown) => (typeof v === "string" ? new Date(v) : null);

function mapCuenta(x: Record<string, unknown>): CuentaAdmin {
  return {
    uid: String(x.uid),
    email: String(x.email || ""),
    nombre: String(x.nombre || ""),
    roles: (x.roles as AppRole[]) || ["viewer"],
    activo: x.activo !== false,
    sinPerfil: !!x.sinPerfil,
    creadoEn: d(x.creadoEn),
    ultimoAcceso: d(x.ultimoAcceso),
    ultimaActividad: d(x.ultimaActividad),
  };
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error("No hay sesión activa");
  const token = await user.getIdToken();
  const res = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(init.headers || {}),
    },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Error ${res.status}`);
  return json as T;
}

export const useUsersAdminStore = create<State>((set, get) => ({
  users: [],
  auditoria: [],
  loading: false,
  error: null,

  fetchUsers: async () => {
    set({ loading: true, error: null });
    try {
      const { users } = await api<{ users: Record<string, unknown>[] }>("/api/admin/users");
      set({ users: users.map(mapCuenta), loading: false });
    } catch (err) {
      set({ loading: false, error: err instanceof Error ? err.message : "Error al cargar cuentas" });
    }
  },

  fetchAuditoria: async () => {
    try {
      const { items } = await api<{ items: Record<string, unknown>[] }>("/api/admin/auditoria");
      set({
        auditoria: items.map((x) => ({
          id: String(x.id),
          accion: x.accion as AccionAuditoria,
          actorNombre: (x.actorNombre as string) ?? null,
          objetivoUid: (x.objetivoUid as string) ?? null,
          objetivoEmail: (x.objetivoEmail as string) ?? null,
          detalle: (x.detalle as Record<string, unknown>) ?? null,
          fecha: d(x.fecha),
        })),
      });
    } catch (err) {
      console.warn("auditoría:", err);
    }
  },

  createUser: async (data) => {
    const json = await api<Record<string, unknown>>("/api/admin/users", {
      method: "POST",
      body: JSON.stringify(data),
    });
    const cuenta = mapCuenta(json);
    set({ users: [...get().users, cuenta].sort((a, b) => a.email.localeCompare(b.email)) });
    get().fetchAuditoria();
    return cuenta;
  },

  updateUser: async (uid, data) => {
    await api(`/api/admin/users/${uid}`, { method: "PATCH", body: JSON.stringify(data) });
    // la contraseña nunca se guarda en el estado
    const { password: _omit, ...visible } = data;
    void _omit;
    set({ users: get().users.map((u) => (u.uid === uid ? { ...u, ...visible, sinPerfil: false } : u)) });
    get().fetchAuditoria();
  },

  deleteUser: async (uid) => {
    await api(`/api/admin/users/${uid}`, { method: "DELETE" });
    set({ users: get().users.filter((u) => u.uid !== uid) });
    get().fetchAuditoria();
  },
}));
