import type { CameraControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { shade, useTour } from '../../store/tour';
import { useUi } from '../../store/ui';
