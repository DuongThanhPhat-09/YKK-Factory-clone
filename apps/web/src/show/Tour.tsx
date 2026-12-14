import { Pause, Play, Square } from 'lucide-react';
import { IconButton } from '../components/ui';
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
  const { state, stop, pause, resume, end } = useTour();
  if (state === 'off') return null;
  const running = state === 'running';
}
