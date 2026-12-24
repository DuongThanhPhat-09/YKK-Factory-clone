import { DEFAULT_ROUTES, MACHINES, type ProcessNode, processNodeById, type ProductId } from '@twin/shared';
import { Box } from 'lucide-react';
import { useState } from 'react';
import { RouteDiagram } from '../components/RouteDiagram';
import { Button, Card, Segments } from '../components/ui';
import { useT } from '../i18n';
import { useUi } from '../store/ui';
import { PRODUCT_OPTIONS } from './products';
import { Sheet } from './Sheet';
import { WHAT } from './words';

/** Opens a step where it happens: at a machine that does it, or in the store. */
function visit(n: ProcessNode): void {
  const ui = useUi.getState();
  const m = n.stageId ? MACHINES.find((x) => x.stageId === n.stageId) : undefined;
  if (m) ui.focusMachine(m.id);
  else ui.selectDepartment(n.departmentId);
}

export default function Processes() {
  const t = useT();
  const [id, setId] = useState<ProductId>('coil');
  const { setRoute, overview } = useUi.getState();
  const route = DEFAULT_ROUTES.find((r) => r.id === id)!;
  const steps = [...route.streams.flatMap((s) => s.steps), ...route.tail]
    .map((x) => processNodeById.get(x)!)
    .filter((n) => n.stageId && WHAT[n.stageId]);
  return (
    <Sheet
      title={t('Processes')}
      right={
        <>
          <Segments
            label={t('Product')}
            value={id}
            options={PRODUCT_OPTIONS.map((p) => ({ ...p, label: t(p.label) }))}
            onPick={setId}
          />
          <Button
            onClick={() => {
              overview();
              setRoute(id);
            }}
          >
            <Box size={14} aria-hidden /> {t('Show route in 3D')}
          </Button>
        </>
      }
    >
      <Card>
        {/* On a phone it is wider than the screen, so that it can be read. */}
        <div className="overflow-x-auto" tabIndex={-1}>
          <RouteDiagram route={route} onOpen={visit} />
        </div>
        <p className="mt-2 text-[11px] text-ink-3">{t(route.disclaimer)}</p>
      </Card>
      <ol aria-label={t('Steps')} className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {steps.map((n) => (
          <li key={n.id}>
            <button
              onClick={() => visit(n)}
              className="h-full w-full rounded-xl border border-line bg-panel px-3 py-2.5 text-left transition-colors hover:border-accent"
            >
              <span className="block text-sm font-semibold">{t(n.label)}</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-ink-2">{t(WHAT[n.stageId!]!)}</span>
            </button>
          </li>
        ))}
      </ol>
    </Sheet>
  );
}
