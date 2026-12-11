import { DEPARTMENTS, type FlowSample, formatSimTime } from '@twin/shared';
import { ChartLine, Table2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useResource } from '../api';
import { BarList, TimeChart } from '../components/charts';
import { Button, Card, compact, duration, Empty, num, Page, Segments, Stat } from '../components/ui';
import { CAUSE } from '../scene/flow/where';
import { useLive } from '../store/live';

const RANGES = [
  { id: 60, label: '1 h' },
  { id: 240, label: '4 h' },
  { id: 480, label: '8 h' },
  { id: 1440, label: '24 h' },
];
const MAKERS = DEPARTMENTS.filter((d) => d.outputStage !== null);

function Tiles() {
  const s = useLive((x) => x.live?.flow.stats);
  if (!s) return null;
  return (
    <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
      <Stat label="Raw" value={`${compact(s.rawKg)} kg`} />
      <Stat label="In progress" value={num(s.wipBatches)} sub="batches" />
      <Stat label="Finished" value={`${compact(s.finishedPcs)} pcs`} />
      <Stat label="In transit" value={num(s.activeTransfers)} sub="batches" />
      <Stat
        label="Blocked"
        value={num(s.blockedMachines)}
        sub="machines"
        tone={s.blockedMachines > 0 ? 'warn' : undefined}
      />
      <Stat label="Shortages" value={num(s.shortages)} tone={s.shortages > 0 ? 'crit' : undefined} />
      <Stat label="Throughput" value={num(s.throughput)} sub="pcs/min" />
      <Stat label="Lead time" value={s.leadTimeMin === null ? '–' : duration(s.leadTimeMin)} />
    </div>
  );
}

/** Which stage held up production most, over time. One row per stage. */
function Timeline({ data }: { data: FlowSample[] }) {
  const rows = useMemo(() => {
    const count = new Map<string, { name: string; n: number }>();
    for (const s of data)
      if (s.bottleneck) {
        const row = count.get(s.bottleneck.stageId) ?? { name: s.bottleneck.stage, n: 0 };
        row.n++;
        count.set(s.bottleneck.stageId, row);
      }
    return [...count].sort((a, b) => b[1].n - a[1].n).slice(0, 6);
  }, [data]);
  if (data.length < 2) return <Empty>Collecting…</Empty>;
  if (rows.length === 0) return <Empty>None</Empty>;
  const t0 = data[0]!.t;
  const span = data.at(-1)!.t - t0 + (data[1]!.t - t0);
  return (
    <div className="text-[11px]">
      <div className="mb-2 flex gap-4 text-ink-2">
        <span className="flex items-center gap-1.5">
          <i className="size-2.5 rounded-sm" style={{ background: CAUSE.FAILURE.color }} /> Stopped
        </span>
        <span className="flex items-center gap-1.5">
          <i className="size-2.5 rounded-sm" style={{ background: CAUSE.QUEUE.color }} /> Waiting
        </span>
      </div>
      {rows.map(([id, row]) => (
        <div key={id} className="mb-1 flex items-center gap-2">
          <span className="w-32 shrink-0 truncate text-ink-2" title={row.name}>
            {row.name}
          </span>
          <div className="relative h-4 flex-1 rounded bg-[#1a2438]">
            {data.map((s, i) => {
              if (s.bottleneck?.stageId !== id) return null;
              const end = data[i + 1]?.t ?? s.t + (span + t0 - data.at(-1)!.t);
              const cause = CAUSE[s.bottleneck.cause];
              return (
                <i
                  key={s.t}
                  title={`${formatSimTime(s.t)}: ${cause.label}`}
                  className="absolute inset-y-0 rounded-[2px] hover:brightness-125"
                  style={{
                    left: `${((s.t - t0) / span) * 100}%`,
                    width: `calc(${((end - s.t) / span) * 100}% - 1px)`,
                    background: cause.color,
                  }}
                />
              );
            })}
          </div>
        </div>
      ))}
      <div className="tnum ml-34 flex justify-between text-ink-3">
        <span>{formatSimTime(t0)}</span>
        <span>{formatSimTime(data.at(-1)!.t)}</span>
      </div>
    </div>
  );
}

function FlowRate({ data }: { data: FlowSample[] }) {
  const [id, setId] = useState('PCK');
  const d = MAKERS.find((x) => x.id === id)!;
  return (
    <Card
      title={`Output, ${d.unit}/min`}
      right={
        <select
          aria-label="Department"
          className="field py-1 text-xs"
          value={id}
          onChange={(e) => setId(e.target.value)}
        >
          {MAKERS.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      }
    >
      <TimeChart
        data={data.map((s) => ({ t: s.t, rate: s.flow[id] ?? 0 }))}
        series={[{ key: 'rate', name: d.name }]}
        format={(v) => num(v, v > 0 && v < 10 ? 1 : 0)}
      />
    </Card>
  );
}

function Table({ data }: { data: FlowSample[] }) {
  return (
    <Card title="Samples">
      <div className="max-h-96 overflow-auto">
        <table className="tnum w-full text-right text-xs">
          <thead className="sticky top-0 bg-panel text-ink-3">
            <tr>
              {[
                'Time',
                'Raw kg',
                'WIP',
                'Finished pcs',
                'Transfers',
                'Processing',
                'Waiting',
                'Blocked',
                'Shortages',
                'Pcs/min',
                'Bottleneck',
              ].map((h) => (
                <th key={h} className="py-1.5 pl-3 font-medium first:pl-0 first:text-left">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...data].reverse().map((s) => (
              <tr key={s.t} className="border-t border-line/60">
                <td className="py-1 text-left">{formatSimTime(s.t)}</td>
                <td>{num(s.rawKg)}</td>
                <td>{s.wipBatches}</td>
                <td>{num(s.finishedPcs)}</td>
                <td>{s.activeTransfers}</td>
                <td>{s.processing}</td>
                <td>{s.waiting}</td>
                <td>{s.blockedMachines}</td>
                <td>{s.shortages}</td>
                <td>{num(s.throughput)}</td>
                <td className="pl-3">{s.bottleneck?.stage ?? 'None'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/** Material flow figures of the whole factory. All of them come from the simulation server. */
export default function FlowDashboard() {
  const [range, setRange] = useState(240);
  const [table, setTable] = useState(false);
  const { data, error } = useResource<FlowSample[]>(`/flow/history?range=${range}`, 5000);
  const latest = data?.at(-1);
  const jobMin = useMemo(
    () =>
      MAKERS.flatMap((d) => {
        const v = (data ?? []).flatMap((s) => s.jobMin[d.id] ?? []);
        return v.length > 0 ? [{ name: d.short, value: v.reduce((a, b) => a + b, 0) / v.length }] : [];
      }),
    [data],
  );
  return (
    <Page
      title="Material"
      right={
        <>
          <Segments label="Time range" value={range} options={RANGES} onPick={setRange} />
          <Button onClick={() => setTable(!table)} aria-pressed={table}>
            {table ? <ChartLine size={14} aria-hidden /> : <Table2 size={14} aria-hidden />}
            {table ? 'Charts' : 'Table'}
          </Button>
        </>
      }
    >
      <Tiles />
      {error && <p className="mb-2 text-xs text-amber-300">{error}</p>}
      {data && table && <Table data={data} />}
      {data && !table && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
          <FlowRate data={data} />
          <Card title="Work in progress">
            <TimeChart
              data={data}
              series={[
                { key: 'wipBatches', name: 'All' },
                { key: 'waiting', name: 'Waiting' },
                { key: 'processing', name: 'Processing' },
              ]}
            />
          </Card>
          <Card title="Throughput, pcs/min">
            <TimeChart data={data} series={[{ key: 'throughput', name: 'Packed' }]} area />
          </Card>
          <Card title="Batches by department">
            <BarList
              data={DEPARTMENTS.map((d) => ({ name: d.short, value: latest?.stock[d.id] ?? 0 })).sort(
                (a, b) => b.value - a.value,
              )}
              format={(v) => num(v)}
            />
          </Card>
          <Card title="Time per job">
            <BarList
              data={[...jobMin].sort((a, b) => b.value - a.value)}
              unit=" min"
              format={(v) => num(v, 1)}
            />
          </Card>
          <Card title="Bottlenecks">
            <Timeline data={data} />
          </Card>
        </div>
      )}
    </Page>
  );
}
