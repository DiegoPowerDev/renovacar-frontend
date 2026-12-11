import CatalogoDashboard from "@/components/dashboard/catalogoDashboard";
import ClientsDashboard from "@/components/dashboard/clientsDashboard";
import ProfileDashboard from "@/components/dashboard/profileDashboard";
import VehiclesDashboard from "@/components/dashboard/vehiclesDashboard";
import MainDashboard from "@/components/dashboard/mainDashboard";
import OrdenesDashboard from "@/components/dashboard/ordenesDashboard";
import UsersAdminDashboard from "@/components/dashboard/usersAdminDashboard";
import {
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
    title: "Dashboard",
    grupo: "Operación",
    icon: Home,
    enable: true,
    component: MainDashboard,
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
    title: "Órdenes",
    grupo: "Operación",
    icon: BriefcaseBusiness,
    enable: true,
    component: OrdenesDashboard,
    permission: "ordenes.write",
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
