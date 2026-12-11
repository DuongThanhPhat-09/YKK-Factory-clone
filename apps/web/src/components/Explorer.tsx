import { BUILDINGS, DEPARTMENTS, departmentsOnFloor, MACHINES } from '@twin/shared';
import { Building2, Factory, Layers } from 'lucide-react';
import { memo } from 'react';
import { useLive } from '../store/live';
import { useUi } from '../store/ui';
import { StatusIcon } from './ui';
