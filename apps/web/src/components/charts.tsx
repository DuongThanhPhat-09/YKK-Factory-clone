import { formatSimTime } from '@twin/shared';
import type { ReactNode } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { compact, num } from './ui';

/** Categorical order validated for colour-vision deficiency on the #111827 panel surface. */
export const SERIES = ['#338ced', '#e76624', '#00a888'] as const;
const GRID = '#1f2b42';
const AXIS = { stroke: '#7486a2', fontSize: 11, tickLine: false, axisLine: { stroke: GRID } } as const;

export interface SeriesDef {
  key: string;
  name: string;
  color?: string;
  dashed?: boolean;
}

const asNumber = (v: unknown) => (typeof v === 'number' ? v : Number(v));

function TooltipBox({
  active,
  payload,
  label,
  format,
  time,
}: {
  active?: boolean;
  payload?: readonly { name?: unknown; value?: unknown; color?: string }[];
  label?: unknown;
  format: (v: number) => string;
  time: (v: number) => string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-line bg-[#0b1220] px-2.5 py-1.5 text-xs shadow-xl">
      <div className="mb-0.5 text-ink-3">{typeof label === 'number' ? time(label) : String(label)}</div>
      {payload.map((p, i) => (
        <div key={i} className="tnum flex items-center gap-2">
          <i className="h-0.5 w-3" style={{ background: p.color }} />
          <span className="text-ink-2">{String(p.name)}</span>
          <b className="ml-auto text-ink">{format(asNumber(p.value))}</b>
        </div>
      ))}
    </div>
  );
}

function Legend({ series }: { series: SeriesDef[] }) {
  if (series.length < 2) return null;
  return (
    <div className="mb-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-2">
      {series.map((s, i) => (
        <span key={s.key} className="flex items-center gap-1.5">
          <i
            className="w-4 border-t-2"
            style={{
              borderColor: s.color ?? SERIES[i % SERIES.length]!,
              borderStyle: s.dashed ? 'dashed' : 'solid',
            }}
          />
          {s.name}
        </span>
      ))}
    </div>
  );
}

interface TimeProps<T extends { t: number }> {
  data: T[];
  series: SeriesDef[];
  height?: number;
  format?: (v: number) => string;
  area?: boolean;
  domain?: [number | 'auto', number | 'auto'];
  limit?: { y: number; label: string };
  time?: (v: number) => string;
}

/** Line or area over simulated time, with crosshair tooltip. One y-axis only. */
export function TimeChart<T extends { t: number }>({
  data,
  series,
  height = 200,
  format = (v) => num(v),
  area,
  domain = [0, 'auto'],
  limit,
  time = formatSimTime,
}: TimeProps<T>) {
  if (data.length < 2)
    return (
      <div className="grid place-items-center text-xs text-ink-3" style={{ height }}>
        Collecting data…
      </div>
    );
  const axes: ReactNode = [
    <CartesianGrid key="g" stroke={GRID} vertical={false} />,
    <XAxis
      key="x"
      dataKey="t"
      type="number"
      domain={['dataMin', 'dataMax']}
      tickFormatter={(v: number) => time(v).replace(/^D\d+ /, '')}
      {...AXIS}
      minTickGap={42}
    />,
    <YAxis
      key="y"
      width={46}
      tickFormatter={format}
      {...AXIS}
      axisLine={false}
      interval={0}
      domain={domain}
      allowDataOverflow={domain[1] !== 'auto'}
    />,
    <Tooltip
      key="t"
      isAnimationActive={false}
      cursor={{ stroke: '#4a5f82' }}
      content={(p) => (
        <TooltipBox
          active={p.active}
          payload={p.payload as never}
          label={p.label}
          format={format}
          time={time}
        />
      )}
    />,
    limit ? (
      <ReferenceLine
        key="l"
        y={limit.y}
        stroke="#f59e0b"
        strokeDasharray="4 4"
        label={{ value: limit.label, fill: '#9fb0c8', fontSize: 10, position: 'insideTopRight' }}
      />
    ) : null,
  ];
  return (
    <div>
      <Legend series={series} />
      <ResponsiveContainer width="100%" height={height}>
        {area ? (
          <AreaChart data={data} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
            {axes}
            {series.map((s, i) => {
              const c = s.color ?? SERIES[i % SERIES.length]!;
              return (
                <Area
                  key={s.key}
                  dataKey={s.key}
                  name={s.name}
                  stroke={c}
                  fill={c}
                  fillOpacity={s.dashed ? 0 : 0.12}
                  strokeWidth={2}
                  {...(s.dashed ? { strokeDasharray: '5 4' } : {})}
                  dot={false}
                  isAnimationActive={false}
                />
              );
            })}
          </AreaChart>
        ) : (
          <LineChart data={data} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
            {axes}
            {series.map((s, i) => (
              <Line
                key={s.key}
                dataKey={s.key}
                name={s.name}
                stroke={s.color ?? SERIES[i % SERIES.length]!}
                strokeWidth={2}
                {...(s.dashed ? { strokeDasharray: '5 4' } : {})}
                dot={false}
                activeDot={{ r: 4 }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

export interface BarRow {
  name: string;
  value: number;
  color?: string;
  /** Extra detail shown in the tooltip. */
  note?: string;
}

/** Horizontal bars with the value at the tip. */
export function BarList({
  data,
  format = compact,
  unit = '',
  max,
  reference,
}: {
  data: BarRow[];
  format?: (v: number) => string;
  unit?: string;
  max?: number;
  reference?: number;
}) {
  if (data.length === 0)
    return <div className="grid h-32 place-items-center text-xs text-ink-3">No data in this period</div>;
  return (
    <ResponsiveContainer width="100%" height={Math.max(90, data.length * 34 + 12)}>
      <BarChart data={data} layout="vertical" margin={{ top: 2, right: 58, bottom: 2, left: 0 }}>
        <XAxis type="number" hide domain={[0, max ?? 'dataMax']} />
        <YAxis type="category" dataKey="name" width={122} {...AXIS} axisLine={false} interval={0} />
        {reference !== undefined && <ReferenceLine x={reference} stroke="#7486a2" strokeDasharray="4 4" />}
        <Tooltip
          isAnimationActive={false}
          cursor={{ fill: 'rgba(120,150,200,.07)' }}
          content={({ active, payload }) => {
            const row = payload?.[0]?.payload as BarRow | undefined;
            if (!active || !row) return null;
            return (
              <div className="rounded-md border border-line bg-[#0b1220] px-2.5 py-1.5 text-xs shadow-xl">
                <div className="text-ink-3">{row.name}</div>
                <b className="tnum">
                  {format(row.value)}
                  {unit}
                </b>
                {row.note && <div className="tnum text-ink-2">{row.note}</div>}
              </div>
            );
          }}
        />
        <Bar dataKey="value" barSize={14} radius={[0, 4, 4, 0]} isAnimationActive={false}>
          {data.map((d) => (
            <Cell key={d.name} fill={d.color ?? SERIES[0]} />
          ))}
          <LabelList
            dataKey="value"
            position="right"
            fill="#e6edf7"
            fontSize={11}
            formatter={(v: unknown) => `${format(asNumber(v))}${unit}`}
          />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
