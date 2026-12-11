import {
  Activity,
  Bell,
  Boxes,
  ChartColumn,
  Ellipsis,
  Factory,
  FlaskConical,
  Gauge,
  Info,
  Layers2,
  Lightbulb,
  List,
  type LucideIcon,
  Package,
  PencilRuler,
  Route,
  Settings2,
  Truck,
  Warehouse,
  Waypoints,
  Wrench,
  TriangleAlert,
} from 'lucide-react';
import type { ModuleId } from './store/ui';

export interface PageDef {
  id: ModuleId;
  label: string;
  icon: LucideIcon;
}
export interface SectionDef {
  id: 'factory' | 'production' | 'logistics' | 'analytics' | 'more';
  label: string;
  icon: LucideIcon;
  pages: PageDef[];
}

/** Where everything is. The first page of a section is the one it opens on. */
export const SECTIONS: SectionDef[] = [
  {
    id: 'factory',
    label: 'Factory',
    icon: Factory,
    pages: [{ id: 'twin', label: 'Factory', icon: Factory }],
  },
  {
    id: 'production',
    label: 'Production',
    icon: Activity,
    pages: [
      { id: 'process', label: 'Flow', icon: Waypoints },
      { id: 'machines', label: 'Machines', icon: Layers2 },
      { id: 'batches', label: 'Batches', icon: Package },
      { id: 'stock', label: 'Stock', icon: Boxes },
      { id: 'events', label: 'Events', icon: List },
    ],
  },
  {
    id: 'logistics',
    label: 'Logistics',
    icon: Truck,
    pages: [
      { id: 'logistics', label: 'Fleet', icon: Route },
      { id: 'warehouse', label: 'Storage', icon: Warehouse },
    ],
  },
  {
    id: 'analytics',
    label: 'Analytics',
    icon: ChartColumn,
    pages: [
      { id: 'dashboard', label: 'KPIs', icon: Gauge },
      { id: 'flowstats', label: 'Material', icon: Package },
      { id: 'bottlenecks', label: 'Bottlenecks', icon: TriangleAlert },
    ],
  },
  {
    id: 'more',
    label: 'More',
    icon: Ellipsis,
    pages: [
      { id: 'alarms', label: 'Alarms', icon: Bell },
      { id: 'maintenance', label: 'Maintenance', icon: Wrench },
      { id: 'insights', label: 'Insights', icon: Lightbulb },
      { id: 'lab', label: 'Simulation Lab', icon: FlaskConical },
      { id: 'layout', label: 'Layout Editor', icon: PencilRuler },
      { id: 'settings', label: 'Settings', icon: Settings2 },
      { id: 'about', label: 'About', icon: Info },
    ],
  },
];

export const sectionOf = (module: ModuleId): SectionDef =>
  SECTIONS.find((s) => s.pages.some((p) => p.id === module))!;
