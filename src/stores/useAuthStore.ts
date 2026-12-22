// stores/useAuthStore.ts
import { create } from "zustand";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as fbSignOut,
  User,
} from "firebase/auth";
import {
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  serverTimestamp,
  type Unsubscribe,
} from "firebase/firestore";
import { auth, db } from "@/firebase/config";
import type { AppRole, AppUser } from "@/types/auth";
import {
  normalizarRoles,
  permsFromRoles,
  type Permission,
} from "@/lib/roles";

type AuthState = {
  user: User | null;
  profile: AppUser | null;
  loading: boolean;
  error: string | null;
  init: () => () => void; // devuelve unsubscribe
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  hasRole: (...roles: AppRole[]) => boolean;
  can: (perm: Permission) => boolean;
};

// Roles y permisos viven en lib/roles (compartidos con el servidor)
export type { Permission } from "@/lib/roles";
export { ROLE_PERMS } from "@/lib/roles";

async function loadProfile(
  uid: string,
  email: string | null,
): Promise<AppUser> {
  const ref = doc(db, "usuarios", uid);
  const snap = await getDoc(ref);

  if (snap.exists()) return mapPerfil(uid, email, snap.data());

  // Primer login: crear perfil viewer (el admin lo eleva después)
  const profile: AppUser = {
    uid,
    email: email || "",
    nombre: email?.split("@")[0] || "Usuario",
    roles: ["viewer"],
    activo: true,
  };
  await setDoc(ref, {
    ...profile,
    creadoEn: serverTimestamp(),
    actualizadoEn: serverTimestamp(),
  });
  return profile;
}

function mapPerfil(
  uid: string,
  email: string | null,
  d: Record<string, unknown>,
): AppUser {
  const creado = d.creadoEn as { toDate?: () => Date } | undefined;
  return {
    uid,
    email: (d.email as string) || email || "",
    nombre: (d.nombre as string) || email || "Usuario",
    roles: normalizarRoles(d.roles),
    activo: d.activo !== false,
    creadoEn: creado?.toDate?.() ?? null,
    tutorialVisto: d.tutorialVisto === true,
  };
}

/**
 * Crea funciones de permiso ligadas a un perfil. Se recrean cada vez que
 * cambia el perfil para que los componentes que dependen de `can`
 * (useMemo, React Compiler) se recalculen.
 */
function permisosDe(profile: AppUser | null) {
  const perms = profile ? permsFromRoles(profile.roles) : new Set<Permission>();
  const roles = profile?.roles ?? [];
  return {
    can: (perm: Permission) => perms.has(perm),
    hasRole: (...rs: AppRole[]) => {
      if (!profile) return false;
      if (roles.includes("superadmin")) return true;
      if ((roles.includes("dueno") || roles.includes("admin")) && !rs.includes("superadmin")) return true;
      return rs.some((r) => roles.includes(r));
    },
  };
}

let unsubPerfil: Unsubscribe | null = null;

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  profile: null,
  loading: true,
  error: null,
  ...permisosDe(null),

  init: () => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      unsubPerfil?.();
      unsubPerfil = null;

      if (!user) {
        set({ user: null, profile: null, loading: false, error: null, ...permisosDe(null) });
        return;
      }
      try {
        set({ loading: true });
        const profile = await loadProfile(user.uid, user.email);
        if (!profile.activo) {
          await fbSignOut(auth);
          set({
            user: null,
            profile: null,
            loading: false,
            error: "Usuario desactivado",
            ...permisosDe(null),
          });
          return;
        }
        set({ user, profile, loading: false, error: null, ...permisosDe(profile) });

        // Perfil en vivo: roles/nombre cambian sin recargar; si lo
        // desactivan, se cierra la sesión.
        unsubPerfil = onSnapshot(
          doc(db, "usuarios", user.uid),
          async (snap) => {
            if (!snap.exists()) return;
            const p = mapPerfil(user.uid, user.email, snap.data());
            if (!p.activo) {
              await fbSignOut(auth);
              set({ error: "Tu cuenta fue desactivada" });
              return;
            }
            set({ profile: p, ...permisosDe(p) });
          },
          (err) => console.warn("perfil en vivo:", err.message),
        );
      } catch (err) {
        console.error(err);
        set({
          user,
          profile: null,
          loading: false,
          error: err instanceof Error ? err.message : "Error al cargar perfil",
          ...permisosDe(null),
        });
      }
    });
    return () => {
      unsubPerfil?.();
      unsubPerfil = null;
      unsub();
    };
  },

  login: async (email, password) => {
    set({ error: null, loading: true });
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      // profile lo carga onAuthStateChanged
    } catch (err) {
      const code = (err as { code?: string })?.code;
      const msg =
        code === "auth/invalid-credential"
          ? "Correo o contraseña incorrectos"
          : code === "auth/user-disabled"
            ? "Tu cuenta está desactivada. Contacta al administrador."
            : err instanceof Error
              ? err.message
              : "Error al iniciar sesión";
      set({ loading: false, error: msg });
      throw new Error(msg);
    }
  },

  logout: async () => {
    unsubPerfil?.();
    unsubPerfil = null;
    await fbSignOut(auth);
    set({ user: null, profile: null, error: null, ...permisosDe(null) });
  },
}));
