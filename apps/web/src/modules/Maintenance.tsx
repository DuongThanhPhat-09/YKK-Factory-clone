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
  return (
    <Card title={form.id ? 'Edit task' : 'New task'} className="mb-4">
      <form
        className="grid gap-3 md:grid-cols-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSave();
        }}
      >
        <label className={label}>
          Machine
          <select
            disabled={form.id !== null}
            className="field mt-1 w-full disabled:opacity-60"
            value={form.machineId}
            onChange={(e) => set({ machineId: e.target.value })}
          >
            {MACHINES.map((m) => (
              <option key={m.id} value={m.id}>
                {m.id} {m.name}
              </option>
            ))}
          </select>
        </label>
        <label className={`${label} md:col-span-2`}>
          Title
          <input
            required
            maxLength={120}
            className="field mt-1 w-full"
            value={form.title}
            onChange={(e) => set({ title: e.target.value })}
          />
        </label>
        <label className={label}>
          Type
          <select
            className="field mt-1 w-full"
            value={form.type}
            onChange={(e) => set({ type: e.target.value as Form['type'] })}
          >
            <option value="PREVENTIVE">Preventive</option>
            <option value="CORRECTIVE">Corrective</option>
            <option value="INSPECTION">Inspection</option>
          </select>
        </label>
        <label className={label}>
          Due in, min
          <input
            type="number"
            required
            min={-1440}
            max={10080}
            className="field mt-1 w-full"
            value={form.inMin}
            onChange={(e) => set({ inMin: e.target.valueAsNumber })}
          />
        </label>
        <label className={label}>
          Duration, min
          <input
            type="number"
            required
            min={1}
            max={1440}
            className="field mt-1 w-full"
            value={form.durationMin}
            onChange={(e) => set({ durationMin: e.target.valueAsNumber })}
          />
        </label>
        <label className={`${label} md:col-span-2`}>
          Notes
          <input
            maxLength={500}
            className="field mt-1 w-full"
            value={form.notes}
            onChange={(e) => set({ notes: e.target.value })}
          />
        </label>
        <label className="flex items-center gap-2 text-xs text-ink-2 md:col-span-2">
          <input
            type="checkbox"
            checked={form.autoStart}
            onChange={(e) => set({ autoStart: e.target.checked })}
          />{' '}
          Start when due
        </label>
        <div className="flex justify-end gap-2 md:col-span-2">
          <Button onClick={() => setForm(null)}>Cancel</Button>
          <Button type="submit" variant="primary">
            Save
          </Button>
        </div>
      </form>
    </Card>
  );
}

export default function Maintenance() {
  const { data, reload, error } = useResource<MaintenanceTaskDto[]>('/maintenance', 3000);
  const now = useLive((s) => s.live?.t ?? 0);
  const machines = useLive((s) => s.live?.machines);
  const selectMachine = useUi((s) => s.selectMachine);
  const [form, setForm] = useState<Form | null>(null);

  const act = async (id: string, action: string, message: string) => {
    await command(() => api(`/maintenance/${id}/${action}`, { method: 'POST' }), message);
    await reload();
  };
  const save = async () => {
    if (!form) return;
    const { id, inMin, machineId, ...rest } = form;
    const body = { ...rest, dueMinute: now + inMin };
    const ok = id
      ? await command(() => api(`/maintenance/${id}`, { method: 'PATCH', body }), 'Task updated')
      : await command(
          () => api('/maintenance', { method: 'POST', body: { machineId, ...body } }),
          'Task created',
        );
    if (ok) {
      setForm(null);
      await reload();
    }
  };

  const tasks = data ?? [];
  const overdue = tasks.filter((t) => t.status === 'SCHEDULED' && t.dueMinute < now);
  const upcoming = tasks.filter((t) => t.status === 'SCHEDULED' && t.dueMinute >= now);
  const active = tasks.filter((t) => t.status === 'IN_PROGRESS');
  const done = tasks
    .filter((t) => t.status === 'COMPLETED' || t.status === 'CANCELLED')
    .sort((a, b) => (b.completedAt ?? b.dueMinute) - (a.completedAt ?? a.dueMinute));
  const worst = machines
    ? MACHINES.map((m) => ({ m, health: machines[m.id]!.health }))
        .sort((a, b) => a.health - b.health)
        .slice(0, 8)
    : [];

  const row = (t: MaintenanceTaskDto) => {
    const late = t.status === 'SCHEDULED' && t.dueMinute < now;
    return (
      <li key={t.id} className="flex items-center gap-3 border-b border-line/60 py-2 text-xs last:border-0">
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{t.title}</div>
          <div className="text-ink-3">
            {machineById.get(t.machineId)?.name} · {t.type.toLowerCase()} · {t.durationMin} min
            {t.autoStart && t.status === 'SCHEDULED' && ' · auto'}
          </div>
          {t.notes && <div className="truncate text-ink-2">{t.notes}</div>}
        </div>
        <div className={`tnum w-32 text-right ${late ? 'text-red-400' : 'text-ink-2'}`}>
          {t.status === 'IN_PROGRESS'
            ? `${duration(Math.max(0, (t.startedAt ?? now) + t.durationMin - now))} left`
            : t.status === 'COMPLETED'
              ? `Done ${formatSimTime(t.completedAt ?? 0)}`
              : t.status === 'CANCELLED'
                ? 'Cancelled'
                : late
                  ? `${duration(now - t.dueMinute)} overdue`
                  : `in ${duration(t.dueMinute - now)}`}
        </div>
        <div className="flex w-52 justify-end gap-1">
          {t.status === 'SCHEDULED' && (
            <>
              <Button
                aria-label="Start"
                title="Start now"
                onClick={() => void act(t.id, 'start', 'Maintenance started')}
              >
                <Play size={13} />
              </Button>
              <Button
                aria-label="Edit"
                title="Edit"
                onClick={() =>
                  setForm({
                    id: t.id,
                    machineId: t.machineId,
                    title: t.title,
                    type: t.type,
                    inMin: Math.round(t.dueMinute - now),
                    durationMin: t.durationMin,
                    autoStart: t.autoStart,
                    notes: t.notes,
                  })
                }
              >
                <Pencil size={13} />
              </Button>
              <Button
                aria-label="Cancel"
                title="Cancel task"
                onClick={() => void act(t.id, 'cancel', 'Task cancelled')}
              >
                <X size={13} />
              </Button>
            </>
          )}
          {t.status === 'IN_PROGRESS' && (
            <Button variant="ok" onClick={() => void act(t.id, 'complete', 'Maintenance completed')}>
              <Check size={13} /> Complete
            </Button>
          )}
          <Button aria-label="Locate machine" title="Locate in 3D" onClick={() => selectMachine(t.machineId)}>
            <Crosshair size={13} />
          </Button>
        </div>
      </li>
    );
  };
  const list = (items: MaintenanceTaskDto[], empty: string) =>
    items.length ? <ul>{items.map(row)}</ul> : <Empty>{empty}</Empty>;

  return (
    <Page
      title="Maintenance"
      right={
        <Button variant="primary" onClick={() => setForm({ ...emptyForm })}>
          <Plus size={14} /> New task
        </Button>
      }
    >
      {error && <p className="mb-4 text-sm text-amber-300">{error}</p>}
      <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat label="Overdue" value={overdue.length} tone={overdue.length ? 'crit' : 'ok'} />
        <Stat label="In progress" value={active.length} />
        <Stat label="Upcoming" value={upcoming.length} />
        <Stat label="Completed" value={done.filter((t) => t.status === 'COMPLETED').length} />
      </div>
      {form && <Editor key={form.id ?? 'new'} form={form} setForm={setForm} onSave={() => void save()} />}
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card title="Now">{list([...active, ...overdue], 'None')}</Card>
          <Card title="Upcoming">{list(upcoming, 'None')}</Card>
          <Card title="History">{list(done.slice(0, 20), 'None')}</Card>
        </div>
        <Card title="Lowest health" className="h-fit">
          <ul className="space-y-3">
            {worst.map(({ m, health }) => (
              <li key={m.id}>
                <button className="w-full text-left" onClick={() => selectMachine(m.id)}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="text-ink-2">{m.name}</span>
                    <span className="tnum">{num(health)}%</span>
                  </div>
                  <Meter value={health / 100} label={m.name} />
                </button>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </Page>
  );
}
