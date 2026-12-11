import { useFrame } from '@react-three/fiber';
import { type ReactNode, useEffect, useId, useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { create } from 'zustand';

/**
 * HTML labels anchored to points in the scene.
 *
 * Labels are declared inside the canvas but rendered by one ordinary DOM layer, so they share the
 * application's React root and stay underneath the side panels.
 *
 * The layer also keeps them readable: once a frame it places the labels in order of priority (their
 * `z`, then nearest first) and hides any label that would sit under a panel marked `data-occluder`
 * or on top of a label already placed. A hidden label fades out and stops taking the pointer, so it
 * can never sit between the user and a card's buttons.
 */
interface Entry {
  node: ReactNode;
  z: number;
  interactive: boolean;
}

/** Where a label's anchor fell on screen in the last frame. */
interface Spot {
  x: number;
  y: number;
  /** Depth in normalised device coordinates: smaller is nearer. */
  depth: number;
  inView: boolean;
}

const useLabels = create<{ labels: Record<string, Entry> }>(() => ({ labels: {} }));
const elements = new Map<string, HTMLDivElement>();
const spots = new Map<string, Spot>();
const v = new THREE.Vector3();

/** Room kept clear around panels, and between labels, in pixels. */
export const PANEL_MARGIN = 4;
export const LABEL_GAP = 2;

export function Label({
  position,
  children,
  z = 10,
  interactive = true,
}: {
  position: [number, number, number];
  children: ReactNode;
  z?: number;
  interactive?: boolean;
}) {
  const id = useId();
  const anchor = useRef<THREE.Group>(null);

  // Runs after every render, because the content is new each time.
  useLayoutEffect(() => {
    useLabels.setState((s) => ({ labels: { ...s.labels, [id]: { node: children, z, interactive } } }));
  });
  useLayoutEffect(
    () => () => {
      useLabels.setState((s) => {
        const labels = { ...s.labels };
        delete labels[id];
        return { labels };
      });
      spots.delete(id);
    },
    [id],
  );

  useFrame(({ camera, size }) => {
    if (!anchor.current) return;
    camera.updateMatrixWorld();
    anchor.current.getWorldPosition(v).project(camera);
    let spot = spots.get(id);
    if (!spot) spots.set(id, (spot = { x: 0, y: 0, depth: 0, inView: false }));
    spot.inView = v.z <= 1;
    spot.x = ((v.x + 1) / 2) * size.width;
    spot.y = ((1 - v.y) / 2) * size.height;
    spot.depth = v.z;
  });
  return <group ref={anchor} position={position} />;
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Candidate {
  id: string;
  /** Centre on screen. */
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  depth: number;
}

const overlaps = (a: Box, b: Box, gap: number) =>
  a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.y0 < b.y1 + gap && b.y0 < a.y1 + gap;

/**
 * Which labels may show: highest `z` first, then nearest; a label is dropped when it would touch a
 * panel or a label already kept. Pure, so it can be tested without a browser.
 */
export function placeLabels(labels: Candidate[], panels: Box[]): Set<string> {
  const order = [...labels].sort((a, b) => b.z - a.z || a.depth - b.depth || (a.id < b.id ? -1 : 1));
  const kept: Box[] = [];
  const shown = new Set<string>();
  for (const l of order) {
    const box = { x0: l.x - l.w / 2, y0: l.y - l.h / 2, x1: l.x + l.w / 2, y1: l.y + l.h / 2 };
    if (panels.some((p) => overlaps(box, p, PANEL_MARGIN))) continue;
    if (kept.some((k) => overlaps(box, k, LABEL_GAP))) continue;
    kept.push(box);
    shown.add(l.id);
  }
  return shown;
}

/** How often panel outlines and label sizes are read again: reading layout every frame is costly. */
const MEASURE_MS = 250;

export function LabelLayer() {
  const labels = useLabels((s) => s.labels);
  const layer = useRef<HTMLDivElement>(null);
  const zs = useRef(labels);
  zs.current = labels;

  useEffect(() => {
    let frame = 0;
    let measured = -Infinity;
    let panels: Box[] = [];
    const sizes = new Map<string, { w: number; h: number }>();
    const shown = new Map<string, boolean>();
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const root = layer.current;
      if (!root) return;
      if (now - measured > MEASURE_MS) {
        measured = now;
        const origin = root.getBoundingClientRect();
        panels = [];
        for (const el of document.querySelectorAll<HTMLElement>('[data-occluder]')) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          panels.push({
            x0: r.left - origin.left,
            y0: r.top - origin.top,
            x1: r.right - origin.left,
            y1: r.bottom - origin.top,
          });
        }
        sizes.clear();
        for (const [id, el] of elements) sizes.set(id, { w: el.offsetWidth, h: el.offsetHeight });
      }
      const candidates: Candidate[] = [];
      for (const [id, el] of elements) {
        const spot = spots.get(id);
        if (!spot?.inView) {
          el.style.display = 'none';
          continue;
        }
        el.style.display = '';
        el.style.transform = `translate(-50%,-50%) translate(${spot.x.toFixed(1)}px,${spot.y.toFixed(1)}px)`;
        let size = sizes.get(id);
        if (!size) sizes.set(id, (size = { w: el.offsetWidth, h: el.offsetHeight }));
        candidates.push({
          id,
          x: spot.x,
          y: spot.y,
          w: size.w,
          h: size.h,
          z: zs.current[id]?.z ?? 0,
          depth: spot.depth,
        });
      }
      const keep = placeLabels(candidates, panels);
      for (const [id, el] of elements) {
        const on = keep.has(id);
        if (shown.get(id) === on) continue;
        shown.set(id, on);
        el.style.opacity = on ? '1' : '0';
        el.style.pointerEvents = on ? '' : 'none';
        el.dataset.hidden = on ? '' : 'collision';
      }
      for (const id of shown.keys()) if (!elements.has(id)) shown.delete(id);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div ref={layer} className="pointer-events-none absolute inset-0 isolate overflow-hidden">
      {Object.entries(labels).map(([id, l]) => (
        <div
          key={id}
          data-label
          ref={(el) => {
            if (el) elements.set(id, el);
            else elements.delete(id);
          }}
          className={`absolute top-0 left-0 transition-opacity duration-150 ${l.interactive ? 'pointer-events-auto' : ''}`}
          style={{ zIndex: l.z, transform: 'translate(-200vw,0)' }}
        >
          {l.node}
        </div>
      ))}
    </div>
  );
}
