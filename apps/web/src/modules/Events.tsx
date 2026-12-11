import { FLOW_EVENTS, type FlowEventDto, formatSimTime } from '@twin/shared';
import { useState } from 'react';
import { useResource } from '../api';
import { BatchChip, EVENT_LABEL, placeName, quantityOf } from '../components/batch';
import { Card, Empty, Page } from '../components/ui';

const head = 'px-2 py-1.5 text-left font-medium';
const cell = 'px-2 py-1.5';

export default function Events() {
  const [type, setType] = useState('');
  const { data, error } = useResource<FlowEventDto[]>(
    `/flow/events?limit=120${type ? `&type=${type}` : ''}`,
    3000,
  );
  return (
    <Page
      title="Events"
      right={
        <select
          aria-label="Event type"
          className="field py-1 text-xs"
          value={type}
          onChange={(e) => setType(e.target.value)}
        >
          <option value="">All types</option>
          {FLOW_EVENTS.map((t) => (
            <option key={t} value={t}>
              {EVENT_LABEL[t]}
            </option>
          ))}
        </select>
      }
    >
      <Card>
        {error && <p className="text-xs text-amber-300">{error}</p>}
        <div className="max-h-[calc(100vh-170px)] overflow-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-panel text-ink-3">
              <tr>
                {['Time', 'Event', 'Machine', 'Batch', 'Quantity', 'Note'].map((h) => (
                  <th key={h} className={head}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data?.map((e) => (
                <tr key={e.id} className="border-t border-line/60">
                  <td className={`${cell} tnum whitespace-nowrap`}>{formatSimTime(e.simMinute)}</td>
                  <td className={cell}>{EVENT_LABEL[e.type]}</td>
                  <td className={cell}>{placeName(e.machineId)}</td>
                  <td className={cell}>{e.batchId && <BatchChip id={e.batchId} />}</td>
                  <td className={`${cell} tnum`}>
                    {e.quantity !== null && e.unit ? quantityOf(e.quantity, e.unit) : ''}
                  </td>
                  <td className={`${cell} text-ink-2`}>{e.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {data?.length === 0 && <Empty>None</Empty>}
        </div>
      </Card>
    </Page>
  );
}
