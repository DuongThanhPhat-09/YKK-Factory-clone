import { PROCESS_NODES, processNodeById, type ProductId, type ProductRouteDto } from '@twin/shared';
import { ArrowDown, ArrowUp, Box, Pencil, RotateCcw, Save, X } from 'lucide-react';
import { useState } from 'react';
import { api, command, useResource } from '../api';
import { RouteDiagram } from '../components/RouteDiagram';
import { Button, Card, Page, Segments } from '../components/ui';
import { useUi } from '../store/ui';

interface Draft {
  streams: { name: string; steps: string[] }[];
  tail: string[];
}

function StepList({
  title,
  steps,
  unused,
  onChange,
}: {
  title: string;
  steps: string[];
  unused: string[];
  onChange: (s: string[]) => void;
}) {
  const swap = (i: number, j: number) => {
    const next = [...steps];
    [next[i], next[j]] = [next[j]!, next[i]!];
    onChange(next);
  };
  return (
    <div className="rounded-lg border border-line p-2">
      <div className="mb-1 text-xs font-semibold">{title}</div>
      <ol className="space-y-1">
        {steps.map((s, i) => (
          <li key={s} className="flex items-center gap-1 rounded bg-panel-2 px-2 py-1 text-xs">
            <span className="flex-1">{processNodeById.get(s)!.label}</span>
            <button
              aria-label="Move earlier"
              disabled={i === 0}
              onClick={() => swap(i, i - 1)}
              className="p-0.5 text-ink-3 hover:text-ink disabled:opacity-30"
            >
              <ArrowUp size={13} />
            </button>
            <button
              aria-label="Move later"
              disabled={i === steps.length - 1}
              onClick={() => swap(i, i + 1)}
              className="p-0.5 text-ink-3 hover:text-ink disabled:opacity-30"
            >
              <ArrowDown size={13} />
            </button>
            <button
              aria-label="Remove step"
              disabled={steps.length === 1}
              onClick={() => onChange(steps.filter((x) => x !== s))}
              className="p-0.5 text-ink-3 hover:text-red-400 disabled:opacity-30"
            >
              <X size={13} />
            </button>
          </li>
        ))}
      </ol>
      <select
        aria-label={`Add a step to ${title}`}
        className="field mt-1 w-full text-xs"
        value=""
        onChange={(e) => e.target.value && onChange([...steps, e.target.value])}
      >
        <option value="">Add step…</option>
        {unused.map((id) => (
          <option key={id} value={id}>
            {processNodeById.get(id)!.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export default function ProcessFlow() {
  const { data, reload } = useResource<ProductRouteDto[]>('/routes');
  const [id, setId] = useState<ProductId>('coil');
  const [draft, setDraft] = useState<Draft | null>(null);
  const setRoute = useUi((s) => s.setRoute);
  const overview = useUi((s) => s.overview);
  const route = data?.find((r) => r.id === id);
  const shown: ProductRouteDto | undefined = route && draft ? { ...route, ...draft } : route;
  const used = new Set(draft ? [...draft.streams.flatMap((s) => s.steps), ...draft.tail] : []);
  const unused = PROCESS_NODES.map((n) => n.id).filter((x) => !used.has(x));

  const save = async () => {
    if (draft && (await command(() => api(`/routes/${id}`, { method: 'PUT', body: draft }), 'Route saved'))) {
      setDraft(null);
      await reload();
    }
  };
  const reset = async () => {
    if (await command(() => api(`/routes/${id}`, { method: 'DELETE' }), 'Route reset to default')) {
      setDraft(null);
      await reload();
    }
  };

  return (
    <Page
      title="Flow"
      right={
        <div className="flex flex-wrap gap-2">
          <Segments
            label="Product"
            value={id}
            options={(data ?? []).map((r) => ({
              id: r.id as ProductId,
              label: r.name.replace(' Zipper', '') + (r.isCustom ? ' *' : ''),
              color: r.color,
            }))}
            onPick={(x) => {
              setId(x);
              setDraft(null);
            }}
          />
          <Button
            onClick={() => {
              setRoute(id);
              overview();
            }}
          >
            <Box size={14} aria-hidden /> 3D
          </Button>
          {draft ? (
            <>
              <Button variant="primary" onClick={() => void save()}>
                <Save size={14} aria-hidden /> Save
              </Button>
              <Button onClick={() => setDraft(null)}>Cancel</Button>
            </>
          ) : (
            <Button
              disabled={!route}
              onClick={() =>
                route &&
                setDraft({
                  streams: route.streams.map((s) => ({ ...s, steps: [...s.steps] })),
                  tail: [...route.tail],
                })
              }
            >
              <Pencil size={14} aria-hidden /> Edit
            </Button>
          )}
          {route?.isCustom && !draft && (
            <Button onClick={() => void reset()}>
              <RotateCcw size={14} /> Reset
            </Button>
          )}
        </div>
      }
    >
      {shown && (
        <Card>
          <RouteDiagram route={shown} />
          <p className="mt-2 text-[10px] text-ink-3">{shown.disclaimer}</p>
        </Card>
      )}
      {draft && (
        <Card
          className="mt-4"
          title="Edit route"
          hint="Changes the diagram and the 3D route, not the simulation."
        >
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {draft.streams.map((s, i) => (
              <StepList
                key={s.name}
                title={s.name}
                steps={s.steps}
                unused={unused}
                onChange={(steps) =>
                  setDraft({
                    ...draft,
                    streams: draft.streams.map((x, j) => (j === i ? { ...x, steps } : x)),
                  })
                }
              />
            ))}
            <StepList
              title="After merge"
              steps={draft.tail}
              unused={unused}
              onChange={(tail) => setDraft({ ...draft, tail })}
            />
          </div>
        </Card>
      )}
    </Page>
  );
}
