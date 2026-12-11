import { formatSimTime, machineById, MACHINES, type MaintenanceTaskDto } from '@twin/shared';
import { Check, Crosshair, Pencil, Play, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { api, command, useResource } from '../api';
import { Button, Card, duration, Empty, Meter, num, Page, Stat } from '../components/ui';
import { useLive } from '../store/live';
import { useUi } from '../store/ui';

interface Form {
  id: string | null;
  machineId: string;
  title: string;
  type: MaintenanceTaskDto['type'];
  inMin: number;
  durationMin: number;
  autoStart: boolean;
  notes: string;
}

const emptyForm: Form = {
  id: null,
  machineId: MACHINES[0]!.id,
  title: '',
  type: 'PREVENTIVE',
  inMin: 60,
  durationMin: 20,
  autoStart: true,
  notes: '',
};

function Editor({
  form,
  setForm,
  onSave,
}: {
  form: Form;
  setForm: (f: Form | null) => void;
  onSave: () => void;
}) {
  const set = (patch: Partial<Form>) => setForm({ ...form, ...patch });
  const label = 'block text-xs text-ink-3';
}
