"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  SquareKanban,
  Warehouse,
} from "lucide-react";
import { useAuthStore } from "@/stores/useAuthStore";
import EmberParticles from "@/components/animations/EmberParticles";
import { cn } from "@/lib/utils";

const PUNTOS = [
  { icon: SquareKanban, titulo: "Tablero en vivo", texto: "Cada vehículo, en qué área está y cuánto avanzó." },
  { icon: ShieldCheck, titulo: "Aprobaciones por área", texto: "Mecánica, planchado, pintura, calidad, pago y entrega." },
  { icon: Warehouse, titulo: "Almacén inteligente", texto: "Descuento automático por receta y alertas de stock." },
];

const ANIO = new Date().getFullYear();

const campo =
  "w-full h-11 rounded-xl border border-white/10 bg-white/[0.06] pl-10 pr-3 text-sm text-white placeholder:text-white/40 outline-none transition-colors focus:border-brand-400/60 focus:bg-white/[0.06]";

export default function LoginPage() {
  const router = useRouter();
  const login = useAuthStore((s) => s.login);
  const error = useAuthStore((s) => s.error);
  const user = useAuthStore((s) => s.user);
  const profile = useAuthStore((s) => s.profile);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [ver, setVer] = useState(false);
  const [saving, setSaving] = useState(false);
  const [intento, setIntento] = useState(0);

  // Si ya hay sesión, ir directo al panel
  useEffect(() => {
    if (user && profile) router.replace("/");
  }, [user, profile, router]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);
      await login(email, password);
      router.replace("/");
    } catch {
      setIntento((n) => n + 1); // re-dispara la animación del error
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="relative min-h-dvh w-full grid lg:grid-cols-[1.1fr_1fr] bg-zinc-950 text-white overflow-y-auto">
      {/* Panel de marca */}
      <section className="relative hidden lg:flex flex-col justify-between p-12 overflow-hidden border-r border-white/[0.09]">
        <div
          aria-hidden
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(700px 500px at 20% 20%, rgb(16 185 129 / 0.14), transparent 60%), radial-gradient(600px 500px at 90% 90%, rgb(244 63 94 / 0.10), transparent 60%)",
          }}
        />
        <div aria-hidden className="absolute inset-0 opacity-[0.07] [background-image:linear-gradient(rgb(255_255_255)_1px,transparent_1px),linear-gradient(90deg,rgb(255_255_255)_1px,transparent_1px)] [background-size:48px_48px]" />
        <EmberParticles count={18} maxOpacity={0.35} direction="up" className="absolute inset-0" />

        <div className="relative flex items-center gap-3 rv-fade-up">
          <div className="h-14 rounded-xl bg-white px-3 flex items-center">
            <Image src="/logo.webp" alt="Renova Car" width={156} height={46} className="h-11 w-auto object-contain" priority />
          </div>
          <div>
            <p className="text-lg font-semibold tracking-tight">Renova Car Service</p>
            <p className="text-sm text-white/65">Mecánica · Planchado · Pintura</p>
          </div>
        </div>

        <div className="relative max-w-md">
          <h1 className="text-4xl font-semibold tracking-tight leading-[1.1] rv-fade-up" style={{ animationDelay: "80ms" }}>
            Todo el taller,
            <br />
            <span className="bg-gradient-to-r from-orange-400 to-amber-300 bg-clip-text text-transparent">en una sola vista.</span>
          </h1>
          <ul className="mt-10 flex flex-col gap-5">
            {PUNTOS.map((p, i) => (
              <li key={p.titulo} className="flex gap-4 rv-fade-up" style={{ animationDelay: `${200 + i * 110}ms` }}>
                <span className="size-10 rounded-xl bg-white/[0.05] border border-white/10 flex items-center justify-center shrink-0 text-brand-300">
                  <p.icon size={18} />
                </span>
                <div>
                  <p className="text-sm font-medium">{p.titulo}</p>
                  <p className="text-sm text-white/65">{p.texto}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-white/50">© {ANIO} Renova Car Service</p>
      </section>

      {/* Formulario */}
      <section className="relative flex items-center justify-center p-6 sm:p-12">
        <form onSubmit={onSubmit} className="relative w-full max-w-sm flex flex-col gap-6 rv-fade-up">
          <div className="lg:hidden flex items-center gap-3 mb-2">
            <div className="h-12 rounded-xl bg-white px-2.5 flex items-center">
              <Image src="/logo.webp" alt="Renova Car" width={135} height={40} className="h-9 w-auto object-contain" priority />
            </div>
          </div>

          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Bienvenido</h2>
            <p className="text-sm text-white/65 mt-1">Ingresa con la cuenta que te dio el administrador.</p>
          </div>

          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-white/75">Correo</span>
              <span className="relative">
                <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/55" />
                <input
                  type="email"
                  autoComplete="email"
                  required
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tu@correo.com"
                  className={campo}
                />
              </span>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-white/75">Contraseña</span>
              <span className="relative">
                <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/55" />
                <input
                  type={ver ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className={cn(campo, "pr-11")}
                />
                <button
                  type="button"
                  onClick={() => setVer((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-white/60 hover:text-white"
                  aria-label={ver ? "Ocultar contraseña" : "Mostrar contraseña"}
                >
                  {ver ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </span>
            </label>
          </div>

          {error && (
            <p key={intento} className="text-sm text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-xl px-3.5 py-2.5 rv-pop">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="group h-11 rounded-xl bg-brand-600 text-white text-sm font-semibold flex items-center justify-center gap-2 hover:bg-brand-500 active:scale-[0.99] transition disabled:opacity-60"
          >
            {saving ? (
              <>
                <Loader2 size={16} className="animate-spin" /> Ingresando…
              </>
            ) : (
              <>
                Ingresar <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" />
              </>
            )}
          </button>
        </form>
      </section>
    </div>
  );
}
