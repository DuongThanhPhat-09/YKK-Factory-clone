import { formatSimTime, type WarehouseDef, warehouseById, WAREHOUSES } from '@twin/shared';
import { ArrowDownToLine, ArrowUpFromLine, Box } from 'lucide-react';
import { useState } from 'react';
import { Card, Empty, Meter, num, Page, pct, Segments, Stat, StatusBadge, Button } from '../components/ui';
import { useLive } from '../store/live';
import { useUi } from '../store/ui';
