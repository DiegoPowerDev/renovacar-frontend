import CatalogoDashboard from "@/components/dashboard/catalogoDashboard";
import ClientsDashboard from "@/components/dashboard/clientsDashboard";
import ProfileDashboard from "@/components/dashboard/profileDashboard";
import VehiclesDashboard from "@/components/dashboard/vehiclesDashboard";
import MainDashboard from "@/components/dashboard/mainDashboard";
import OrdenesDashboard from "@/components/dashboard/ordenesDashboard";
import UsersAdminDashboard from "@/components/dashboard/usersAdminDashboard";
import VisualizadorDashboard from "@/components/dashboard/visualizadorDashboard";
import RegistrosDashboard from "@/components/dashboard/registrosDashboard";
import PersonalDashboard from "@/components/dashboard/personalDashboard";
import MisMaterialesDashboard from "@/components/dashboard/misMaterialesDashboard";
import ProduccionDashboard from "@/components/dashboard/produccionDashboard";
import MisTrabajosDashboard from "@/components/dashboard/misTrabajosDashboard";
import AuditoriaDashboard from "@/components/dashboard/auditoriaDashboard";
import FinanzasDashboard from "@/components/dashboard/finanzasDashboard";
import ComercialDashboard from "@/components/dashboard/comercialDashboard";
import PropietariosDashboard from "@/components/dashboard/propietariosDashboard";
import MarketingDashboard from "@/components/dashboard/marketingDashboard";
import {
  Factory,
  Crown,
  Clapperboard,
  Megaphone,
  ScrollText,
  TrendingUp,
  Hammer,
  Boxes,
  ClipboardList,
  MonitorPlay,
  Users,
  BookOpenText,
  BriefcaseBusiness,
  CarFront,
  History,
  Home,
  LucideIcon,
  SquareKanban,
  Warehouse,
  ShieldUser,
  User,
  UserSearch,
} from "lucide-react";
import type { Permission } from "@/stores/useAuthStore";
import HistorialDashboard from "@/components/dashboard/historialDashboard";
import TableroDashboard from "@/components/dashboard/tableroDashboard";
import AlmacenDashboard from "@/components/dashboard/almacenDashboard";

export type GrupoMenu = "Operación" | "Gestión" | "Cuenta";

export interface Screens {
  title: string;
  grupo: GrupoMenu;
  icon: LucideIcon;
  enable: boolean;
  component: React.ComponentType;
  permission?: Permission;
}

export const screens: Screens[] = [
  {
    title: "Propietarios",
    grupo: "Operación",
    icon: Crown,
    enable: true,
    component: PropietariosDashboard,
    permission: "panel.dueno",
  },
  {
    title: "Dashboard",
    grupo: "Operación",
    icon: Home,
    enable: true,
    component: MainDashboard,
    permission: "stats.view",
  },
  {
    title: "Tablero",
    grupo: "Operación",
    icon: SquareKanban,
    enable: true,
    component: TableroDashboard,
    permission: "stats.view",
  },
  {
    title: "Visualizador",
    grupo: "Operación",
    icon: MonitorPlay,
    enable: true,
    component: VisualizadorDashboard,
    permission: "stats.view",
  },
  {
    title: "Comercial",
    grupo: "Operación",
    icon: Megaphone,
    enable: true,
    component: ComercialDashboard,
    permission: "leads.write",
  },
  {
    title: "Marketing",
    grupo: "Operación",
    icon: Clapperboard,
    enable: true,
    component: MarketingDashboard,
    permission: "marketing.view",
  },
  {
    title: "Órdenes",
    grupo: "Operación",
    icon: BriefcaseBusiness,
    enable: true,
    component: OrdenesDashboard,
    permission: "ordenes.write",
  },
  {
    title: "Producción",
    grupo: "Operación",
    icon: Factory,
    enable: true,
    component: ProduccionDashboard,
    permission: "produccion.write",
  },
  {
    title: "Mis trabajos",
    grupo: "Operación",
    icon: Hammer,
    enable: true,
    component: MisTrabajosDashboard,
    permission: "tecnico.panel",
  },
  {
    title: "Mis materiales",
    grupo: "Operación",
    icon: Boxes,
    enable: true,
    component: MisMaterialesDashboard,
    permission: "tecnico.panel",
  },
  {
    title: "Finanzas",
    grupo: "Gestión",
    icon: TrendingUp,
    enable: true,
    component: FinanzasDashboard,
    permission: "finanzas.margen",
  },
  {
    title: "Almacén",
    grupo: "Gestión",
    icon: Warehouse,
    enable: true,
    component: AlmacenDashboard,
    permission: "almacen.view",
  },
  {
    title: "Personal",
    grupo: "Gestión",
    icon: Users,
    enable: true,
    component: PersonalDashboard,
    permission: "materiales.asignar",
  },
  {
    title: "Registros",
    grupo: "Gestión",
    icon: ClipboardList,
    enable: true,
    component: RegistrosDashboard,
    permission: "stats.view",
  },
  {
    title: "Clientes",
    grupo: "Gestión",
    icon: UserSearch,
    enable: true,
    component: ClientsDashboard,
    permission: "clientes.write",
  },
  {
    title: "Vehículos",
    grupo: "Gestión",
    icon: CarFront,
    enable: true,
    component: VehiclesDashboard,
    permission: "vehiculos.write",
  },
  {
    title: "Catálogo",
    grupo: "Gestión",
    icon: BookOpenText,
    enable: true,
    component: CatalogoDashboard,
    permission: "catalogo.write",
  },
  {
    title: "Historial",
    grupo: "Gestión",
    icon: History,
    enable: true,
    component: HistorialDashboard,
    permission: "stats.view",
  },
  {
    title: "Auditoría",
    grupo: "Gestión",
    icon: ScrollText,
    enable: true,
    component: AuditoriaDashboard,
    permission: "auditoria.view",
  },
  {
    title: "Perfil",
    grupo: "Cuenta",
    icon: User,
    enable: true,
    component: ProfileDashboard,
  },
  {
    title: "Superadmin",
    grupo: "Cuenta",
    icon: ShieldUser,
    enable: true,
    component: UsersAdminDashboard,
    permission: "users.manage",
  },
];
