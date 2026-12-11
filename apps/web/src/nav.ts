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
