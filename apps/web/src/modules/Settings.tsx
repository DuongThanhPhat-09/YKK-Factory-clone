import { formatSimTime } from '@twin/shared';
import { type ReactNode, useState } from 'react';
import { control } from '../components/TopBar';
import { Button, Card, Page, Segments, Switch, title } from '../components/ui';
import { useLive } from '../store/live';
import { LIGHTING_PRESETS, QUALITIES, useUi } from '../store/ui';
