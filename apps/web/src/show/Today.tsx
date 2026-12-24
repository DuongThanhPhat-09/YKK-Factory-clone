import { DEPARTMENTS, type LiveState, MACHINES, WAREHOUSES } from '@twin/shared';
import { useShallow } from 'zustand/react/shallow';
import { Card, Meter } from '../components/ui';
import { useNumber, useT } from '../i18n';
import { useLive } from '../store/live';
import { useUi } from '../store/ui';
import { Sheet } from './Sheet';

const PRODUCING = MACHINES.filter((m) => m.stageId !== 'wh');
/** The last machines of a department: what they have made is what it has made. */
const LAST = new Map(
  DEPARTMENTS.filter((d) => d.outputStage).map((d) => [
    d.id,
    MACHINES.filter((m) => m.departmentId === d.id && m.stageId === d.outputStage),
  ]),
);

const madeBy = (live: LiveState, departmentId: string) =>
  LAST.get(departmentId)!.reduce((n, m) => n + live.machines[m.id]!.goodToday, 0);
const working = (live: LiveState, list: typeof MACHINES) =>
  list.filter((m) => live.flow.machines[m.id]?.job && live.machines[m.id]!.status === 'RUNNING').length;

/** The figures at the head of the page, counted from what the simulation reports. */
export const totals = (live: LiveState) => ({
  packed: madeBy(live, 'PCK'),
  shipped: live.demand.shippedToday,
  working: working(live, PRODUCING),
  moved: live.warehouses.reduce((n, w) => n + w.inboundToday + w.outboundToday, 0),
});

function Figure({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-xl border border-line bg-panel p-4">
      <dt className="text-xs text-ink-2">{label}</dt>
      <dd className="mt-1 text-2xl leading-tight font-semibold">{value}</dd>
      <dd className="mt-1 text-[11px] text-ink-3">{note}</dd>
    </div>
  );
}

function DepartmentRow({ id }: { id: string }) {
  const t = useT();
  const number = useNumber();
  const d = DEPARTMENTS.find((x) => x.id === id)!;
  const machines = MACHINES.filter((m) => m.departmentId === id);
  const made = useLive((s) => (s.live ? Math.round(madeBy(s.live, id)) : 0));
  const busy = useLive((s) => (s.live ? working(s.live, machines) : 0));
  return (
    <tr className="border-t border-line/60">
      <th scope="row" className="py-1.5 pr-3 text-left font-medium">
        <button
          onClick={() => useUi.getState().selectDepartment(id)}
          title={t('Show in 3D')}
          className="flex items-center gap-2 text-left hover:text-accent"
        >
          <i aria-hidden className="h-3 w-1 shrink-0 rounded-full" style={{ background: d.color }} />
          {t(d.name)}
        </button>
      </th>
      <td className="tnum py-1.5 pr-3 text-right whitespace-nowrap">
        {number(made)} <span className="text-ink-3">{t(d.unit)}</span>
      </td>
      <td className="tnum py-1.5 text-right whitespace-nowrap text-ink-2">
        {busy}/{machines.length}
      </td>
    </tr>
  );
}

function Store({ id }: { id: string }) {
  const t = useT();
  const w = WAREHOUSES.find((x) => x.id === id)!;
  const full = useLive((s) => {
    const x = s.live?.warehouses.find((y) => y.id === id);
    return x ? x.occupied / x.total : 0;
  });
  return (
    <li>
      <div className="mb-1 flex justify-between gap-3 text-xs">
        <span className="text-ink-2">{t(w.name)}</span>
        <b className="tnum">{Math.round(full * 100)}%</b>
      </div>
      <Meter value={full} label={t(w.name)} />
    </li>
  );
}

/** What the factory has done since the day began: a look at the simulation's own count. */
export default function Today() {
  const t = useT();
  const number = useNumber();
  const now = useLive(useShallow((s) => (s.live ? totals(s.live) : null)));
  if (!now) return <Sheet title={t('Today')} />;
  // The simulation counts its days from six to six.
  const since = t('since 06:00, simulated time');
  return (
    <Sheet title={t('Today')}>
      <dl className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Figure label={t('Zippers packed')} value={number(now.packed)} note={since} />
        <Figure label={t('Zippers shipped')} value={number(now.shipped)} note={since} />
        <Figure
          label={t('Machines working')}
          value={`${now.working}/${PRODUCING.length}`}
          note={t('with a job at this moment')}
        />
        <Figure label={t('Pallets moved')} value={number(now.moved)} note={t('in and out of the stores')} />
      </dl>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={t('By department')} className="lg:col-span-2">
          <table className="w-full text-xs">
            <thead className="text-[11px] text-ink-3">
              <tr>
                <th scope="col" className="pb-1.5 text-left font-medium">
                  {t('Department')}
                </th>
                <th scope="col" className="pr-3 pb-1.5 text-right font-medium">
                  {t('Made today')}
                </th>
                <th scope="col" className="pb-1.5 text-right font-medium">
                  {t('Working')}
                </th>
              </tr>
            </thead>
            <tbody>
              {[...LAST.keys()].map((id) => (
                <DepartmentRow key={id} id={id} />
              ))}
            </tbody>
          </table>
        </Card>
        <Card title={t('Stores')}>
          <ul className="space-y-3">
            {WAREHOUSES.map((w) => (
              <Store key={w.id} id={w.id} />
            ))}
          </ul>
        </Card>
      </div>
      <p className="mt-3 text-[11px] text-ink-3">
        {t('Invented figures from this simulation. They say nothing about any real factory.')}
      </p>
    </Sheet>
  );
}
