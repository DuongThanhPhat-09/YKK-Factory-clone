import type { CameraControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { shade, useTour } from '../../store/tour';
import { useUi } from '../../store/ui';
import { STILL_S, TOUR_STOPS, tourFloor, tourPath, tourShade, tourStill, tourStop, tourView } from './tour';
import type { View } from './views';
