import { Pause, Play, Square } from 'lucide-react';
import { IconButton } from '../components/ui';
import { useT } from '../i18n';
import { TOUR_STOPS } from '../scene/camera/tour';
import { shade, useTour } from '../store/tour';

/** Goes dark for a blink between two floors. Below everything that can be pressed. */
export const TourShade = () => (
  <div
    ref={(el) => {
      shade.el = el;
    }}
    aria-hidden
    className="pointer-events-none absolute inset-0 bg-[#05080e]"
    style={{ opacity: 0 }}
  />
);

/** Where the tour is, and the two things to do about it. Moving the camera by hand ends it too. */
export function TourBar() {
  const t = useT();
  const { state, stop, pause, resume, end } = useTour();
  if (state === 'off') return null;
  const running = state === 'running';
  return (
    <div
      role="group"
      aria-label={t('Factory tour')}
      data-occluder
      className="glass pointer-events-auto flex items-center gap-1 rounded-xl py-1 pr-1 pl-3"
    >
      <span className="text-xs text-ink-2" aria-live="polite">
        <span className="tnum">
          {stop + 1}/{TOUR_STOPS.length}
        </span>{' '}
        <span className="font-semibold text-ink">{t(TOUR_STOPS[stop]!)}</span>
      </span>
      <IconButton
        label={t(running ? 'Pause tour' : 'Resume tour')}
        icon={running ? Pause : Play}
        onClick={running ? pause : resume}
      />
      <IconButton label={t('Stop tour')} icon={Square} onClick={end} />
    </div>
  );
}
