import { BUILDINGS, DEPARTMENTS, DISCLAIMER, INDEPENDENCE_NOTICE, MACHINES } from '@twin/shared';
import { Card, Page } from '../components/ui';

const ASSUMED = [
  'Building dimensions, positions, goods lifts, doors and transport lanes',
  'Machine types, counts, identifiers and placement',
  'Process sequences, cycle times, rates, buffers and product mix',
  'Batches, batch numbers, bills of materials, transport routes and transport times',
  'Warehouse capacities, crane behaviour and stock levels',
  'Temperatures, vibration, power, failure rates and repair times',
  'Every KPI, alarm, maintenance task and shipment',
];

export default function About() {
  return (
    <Page title="About">
      <p className="mb-4 text-sm text-ink-2">{INDEPENDENCE_NOTICE}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Reference" hint="From the project brief. Not verified.">
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink-2">
            <li>Location: Nhon Trach, Dong Nai, Vietnam</li>
            <li>Three main factory buildings; Factories 2 and 3 have two floors</li>
            {BUILDINGS.map((b) => (
              <li key={b.id}>
                <b className="text-ink">{b.name}</b>:{' '}
                {DEPARTMENTS.filter((d) => d.buildingId === b.id)
                  .map((d) => d.name)
                  .join(', ')}
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Invented">
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink-2">
            {ASSUMED.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </Card>
        <Card title="OEE">
          <div className="space-y-1.5 font-mono text-xs text-ink-2">
            <p>Availability = operating time / planned production time</p>
            <p>Performance = ideal cycle time x total count / operating time</p>
            <p>Quality = good count / total count</p>
            <p>OEE = availability x performance x quality</p>
          </div>
          <p className="mt-3 text-sm text-ink-2">
            Departments make different units, so line, department and factory figures first convert counts to
            ideal machine-minutes. Planned maintenance and offline time are excluded from planned time;
            waiting for material counts as lost availability. Storage cranes are left out of factory OEE.
          </p>
        </Card>
        <Card title="Limitations">
          <p className="text-sm text-ink-2">
            {DISCLAIMER}. This application has no connection to any YKK system, equipment or data, and cannot
            be used for planning, capacity or safety decisions. It simulates {MACHINES.length} fictional
            machines. No real dye recipe or chemical process is represented. See FACTORY_ASSUMPTIONS.md for
            the full list.
          </p>
        </Card>
      </div>
    </Page>
  );
}
