"use client";

// Historial del asistente: conversaciones guardadas y cambios hechos con la IA.
// Cada usuario ve lo suyo; el superadmin puede revisar el de todos.
import { useEffect, useMemo, useState } from "react";
import {
  collection,
  getDocs,
  query,
  Timestamp,
  where,
  type QueryConstraint,
} from "firebase/firestore";
import {
  Ban,
  CheckCircle2,
  CircleAlert,
  Loader2,
  MessagesSquare,
  RefreshCw,
  Search,
  Wrench,
} from "lucide-react";
import { db } from "@/firebase/config";
import { cn } from "@/lib/utils";
import { inputCls, selectCls, stagger } from "@/components/kit";
import { useAuthStore } from "@/stores/useAuthStore";
import { useAsistenteStore } from "@/stores/useAsistenteStore";
import { COL_ACCIONES_IA, COL_CONVERSACIONES } from "@/lib/asistente/protocolo";

type Conversacion = {
  id: string;
  uid: string;
  usuarioNombre: string;
  titulo: string;
  ultimoTexto: string;
  totalMensajes: number;
  accionesHechas: number;
  actualizadoEn: Date | null;
};

type AccionIA = {
  id: string;
  uid: string;
  usuarioNombre: string;
  conversacionId: string;
  titulo: string;
  lineas: { etiqueta: string; valor: string }[];
  estado: "hecho" | "cancelado" | "error";
  detalle: string | null;
  fecha: Date | null;
};

const aFecha = (v: unknown) => (v instanceof Timestamp ? v.toDate() : null);

function diaLabel(d: Date | null) {
  if (!d) return "Sin fecha";
  const hoy = new Date();
  const ayer = new Date();
  ayer.setDate(hoy.getDate() - 1);
  if (d.toDateString() === hoy.toDateString()) return "Hoy";
  if (d.toDateString() === ayer.toDateString()) return "Ayer";
  return d.toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long" });
}
const hora = (d: Date | null) =>
  d ? d.toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" }) : "";

function agrupar<T>(items: T[], fecha: (t: T) => Date | null) {
  const grupos: { dia: string; items: T[] }[] = [];
  for (const it of items) {
    const dia = diaLabel(fecha(it));
    const g = grupos[grupos.length - 1];
    if (g && g.dia === dia) g.items.push(it);
    else grupos.push({ dia, items: [it] });
  }
  return grupos;
}

const ESTADO: Record<AccionIA["estado"], { txt: string; cls: string; icon: typeof CheckCircle2 }> = {
  hecho: { txt: "Guardado", cls: "text-emerald-300 border-emerald-500/30 bg-emerald-500/10", icon: CheckCircle2 },
  cancelado: { txt: "Cancelado", cls: "text-white/65 border-white/10 bg-white/[0.07]", icon: Ban },
  error: { txt: "No se guardó", cls: "text-rose-300 border-rose-500/30 bg-rose-500/10", icon: CircleAlert },
};

export default function HistorialAsistente() {
  const uid = useAuthStore((s) => s.user?.uid ?? null);
  const esSuper = useAuthStore((s) => !!s.profile?.roles?.includes("superadmin"));
  const abrirConversacion = useAsistenteStore((s) => s.abrirConversacion);
  const verHistorial = useAsistenteStore((s) => s.verHistorial);
  const actual = useAsistenteStore((s) => s.conversacionId);

  const [tab, setTab] = useState<"conversaciones" | "cambios">("conversaciones");
  const [conversaciones, setConversaciones] = useState<Conversacion[]>([]);
  const [acciones, setAcciones] = useState<AccionIA[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [buscar, setBuscar] = useState("");
  const [filtroEstado, setFiltroEstado] = useState<"" | AccionIA["estado"]>("");
  /** superadmin: "" = mías, "*" = todos, o un uid */
  const [usuario, setUsuario] = useState("");
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    if (!uid) return;
    let vivo = true;
    const filtro: QueryConstraint[] =
      esSuper && usuario === "*" ? [] : [where("uid", "==", esSuper && usuario ? usuario : uid)];
    Promise.all([
      getDocs(query(collection(db, COL_CONVERSACIONES), ...filtro)),
      getDocs(query(collection(db, COL_ACCIONES_IA), ...filtro)),
    ])
      .then(([cs, as]) => {
        if (!vivo) return;
        setConversaciones(
          cs.docs
            .map((d) => {
              const x = d.data();
              return {
                id: d.id,
                uid: x.uid,
                usuarioNombre: x.usuarioNombre ?? "",
                titulo: x.titulo ?? "Conversación",
                ultimoTexto: x.ultimoTexto ?? "",
                totalMensajes: x.totalMensajes ?? 0,
                accionesHechas: x.accionesHechas ?? 0,
                actualizadoEn: aFecha(x.actualizadoEn),
              };
            })
            .sort((a, b) => (b.actualizadoEn?.getTime() ?? 0) - (a.actualizadoEn?.getTime() ?? 0)),
        );
        setAcciones(
          as.docs
            .map((d) => {
              const x = d.data();
              return {
                id: d.id,
                uid: x.uid,
                usuarioNombre: x.usuarioNombre ?? "",
                conversacionId: x.conversacionId,
                titulo: x.titulo ?? "Acción",
                lineas: Array.isArray(x.lineas) ? x.lineas : [],
                estado: x.estado ?? "hecho",
                detalle: x.detalle ?? null,
                fecha: aFecha(x.fecha),
              } as AccionIA;
            })
            .sort((a, b) => (b.fecha?.getTime() ?? 0) - (a.fecha?.getTime() ?? 0)),
        );
        setError(null);
        setCargando(false);
      })
      .catch((e: Error) => {
        if (!vivo) return;
        setError(e.message);
        setCargando(false);
      });
    return () => {
      vivo = false;
    };
  }, [uid, esSuper, usuario, recarga]);

  // personas que aparecen (para el filtro del superadmin)
  const personas = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of conversaciones) m.set(c.uid, c.usuarioNombre || c.uid);
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [conversaciones]);

  const t = buscar.trim().toLowerCase();
  const convFiltradas = conversaciones.filter(
    (c) => !t || `${c.titulo} ${c.ultimoTexto} ${c.usuarioNombre}`.toLowerCase().includes(t),
  );
  const accFiltradas = acciones.filter(
    (a) =>
      (!filtroEstado || a.estado === filtroEstado) &&
      (!t || `${a.titulo} ${a.lineas.map((l) => l.valor).join(" ")} ${a.usuarioNombre}`.toLowerCase().includes(t)),
  );
  const hechas = acciones.filter((a) => a.estado === "hecho").length;
  const verTodos = esSuper && usuario === "*";

  const abrir = (id: string) => {
    verHistorial(false);
    void abrirConversacion(id);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col rv-fade-in">
      {/* pestañas */}
      <div className="shrink-0 px-4 pt-3 space-y-2.5">
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-white/[0.05] p-1">
          {(
            [
              ["conversaciones", "Conversaciones", conversaciones.length, MessagesSquare],
              ["cambios", "Cambios hechos", hechas, Wrench],
            ] as const
          ).map(([id, label, n, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              aria-pressed={tab === id}
              className={cn(
                "flex items-center justify-center gap-1.5 h-8 rounded-lg text-xs font-medium transition",
                tab === id ? "bg-brand-600 text-white" : "text-white/75 hover:text-white hover:bg-white/[0.07]",
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
              <span className={cn("tabular-nums", tab === id ? "text-black/60" : "text-white/55")}>{n}</span>
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-white/50" />
            <input
              value={buscar}
              onChange={(e) => setBuscar(e.target.value)}
              placeholder={tab === "cambios" ? "Buscar placa, monto, cliente…" : "Buscar en conversaciones…"}
              aria-label="Buscar en el historial"
              className={cn(inputCls, "pl-8 h-8 text-xs")}
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setCargando(true);
              setRecarga((n) => n + 1);
            }}
            title="Actualizar"
            aria-label="Actualizar historial"
            className="h-8 w-8 shrink-0 rounded-lg border border-white/10 bg-white/[0.07] flex items-center justify-center text-white/75 hover:text-white hover:bg-white/10 transition"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", cargando && "rv-spin")} />
          </button>
        </div>

        {(esSuper || tab === "cambios") && (
          <div className="flex gap-2">
            {esSuper && (
              <select
                value={usuario}
                onChange={(e) => {
                  setCargando(true);
                  setUsuario(e.target.value);
                }}
                aria-label="Usuario"
                className={cn(selectCls, "h-8 text-xs flex-1")}
              >
                <option value="">Mi historial</option>
                <option value="*">Todos los usuarios</option>
                {personas
                  .filter(([id]) => id !== uid)
                  .map(([id, nombre]) => (
                    <option key={id} value={id}>
                      {nombre}
                    </option>
                  ))}
              </select>
            )}
            {tab === "cambios" && (
              <select
                value={filtroEstado}
                onChange={(e) => setFiltroEstado(e.target.value as typeof filtroEstado)}
                aria-label="Estado de la acción"
                className={cn(selectCls, "h-8 text-xs flex-1")}
              >
                <option value="">Todas</option>
                <option value="hecho">Guardadas</option>
                <option value="cancelado">Canceladas</option>
                <option value="error">Con error</option>
              </select>
            )}
          </div>
        )}
      </div>

      {/* lista */}
      <div className="flex-1 min-h-0 overflow-y-auto rv-scroll px-4 py-3">
        {cargando ? (
          <div className="h-full flex items-center justify-center text-white/60">
            <Loader2 className="h-5 w-5 rv-spin" />
          </div>
        ) : error ? (
          <p className="text-sm text-rose-300">No se pudo cargar el historial: {error}</p>
        ) : tab === "conversaciones" ? (
          convFiltradas.length === 0 ? (
            <Vacio texto={t ? "Nada coincide con la búsqueda." : "Aún no hay conversaciones guardadas."} />
          ) : (
            agrupar(convFiltradas, (c) => c.actualizadoEn).map((g) => (
              <section key={g.dia} className="mb-4">
                <h3 className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-white/55 first-letter:uppercase">
                  {g.dia}
                </h3>
                <ul className="space-y-1.5">
                  {g.items.map((c, i) => (
                    <li key={c.id} className="rv-fade-up" style={stagger(i, 30)}>
                      <button
                        type="button"
                        onClick={() => abrir(c.id)}
                        className={cn(
                          "w-full text-left rounded-xl border px-3 py-2.5 transition hover:bg-white/[0.06] hover:border-brand-400/40",
                          c.id === actual ? "border-brand-400/50 bg-brand-500/10" : "border-white/10 bg-white/[0.04]",
                        )}
                      >
                        <div className="flex items-start gap-2">
                          <p className="flex-1 min-w-0 text-sm text-white/90 font-medium truncate">{c.titulo}</p>
                          <span className="shrink-0 text-[11px] text-white/55 tabular-nums">{hora(c.actualizadoEn)}</span>
                        </div>
                        {c.ultimoTexto && <p className="mt-0.5 text-xs text-white/65 line-clamp-2">{c.ultimoTexto}</p>}
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                          {verTodos && <span className="text-sky-300/80">{c.usuarioNombre}</span>}
                          <span className="text-white/55">{c.totalMensajes} mensajes</span>
                          {c.accionesHechas > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-1.5 text-emerald-300">
                              <Wrench className="h-2.5 w-2.5" />
                              {c.accionesHechas} {c.accionesHechas === 1 ? "cambio" : "cambios"}
                            </span>
                          )}
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )
        ) : accFiltradas.length === 0 ? (
          <Vacio texto={t || filtroEstado ? "Nada coincide con el filtro." : "Aún no se hizo ningún cambio con el asistente."} />
        ) : (
          agrupar(accFiltradas, (a) => a.fecha).map((g) => (
            <section key={g.dia} className="mb-4">
              <h3 className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-white/55">{g.dia}</h3>
              <ul className="space-y-1.5">
                {g.items.map((a, i) => {
                  const e = ESTADO[a.estado] ?? ESTADO.hecho;
                  const Icon = e.icon;
                  return (
                    <li
                      key={a.id}
                      className="rv-fade-up rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5"
                      style={stagger(i, 30)}
                    >
                      <div className="flex items-center gap-2">
                        <p className="flex-1 min-w-0 text-sm font-medium text-white/90 truncate">{a.titulo}</p>
                        <span className={cn("inline-flex items-center gap-1 rounded-full border px-1.5 py-px text-[10px]", e.cls)}>
                          <Icon className="h-3 w-3" />
                          {e.txt}
                        </span>
                      </div>
                      <dl className="mt-1 space-y-0.5">
                        {a.lineas.slice(0, 4).map((l, j) => (
                          <div key={j} className="flex gap-2 text-[12px]">
                            <dt className="w-24 shrink-0 truncate text-white/55">{l.etiqueta}</dt>
                            <dd className="min-w-0 flex-1 truncate text-white/85">{l.valor}</dd>
                          </div>
                        ))}
                      </dl>
                      {a.estado === "error" && a.detalle && <p className="mt-1 text-[11px] text-rose-300/80">{a.detalle}</p>}
                      <div className="mt-1.5 flex items-center gap-2 text-[11px] text-white/55">
                        <span className="tabular-nums">{hora(a.fecha)}</span>
                        {(verTodos || (esSuper && usuario && usuario !== uid)) && (
                          <span className="text-sky-300/80">{a.usuarioNombre}</span>
                        )}
                        <button
                          type="button"
                          onClick={() => abrir(a.conversacionId)}
                          className="ml-auto text-brand-300 hover:text-brand-200 transition"
                        >
                          Ver conversación →
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>
    </div>
  );
}

function Vacio({ texto }: { texto: string }) {
  return (
    <div className="h-full flex flex-col items-center justify-center gap-2 text-center text-white/60 rv-fade-in">
      <MessagesSquare className="h-8 w-8 text-white/35" />
      <p className="text-sm">{texto}</p>
    </div>
  );
}
