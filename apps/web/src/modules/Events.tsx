import { FLOW_EVENTS, type FlowEventDto, formatSimTime } from '@twin/shared';
import { useState } from 'react';
import { useResource } from '../api';
import { BatchChip, EVENT_LABEL, placeName, quantityOf } from '../components/batch';
import { Card, Empty, Page } from '../components/ui';

const head = 'px-2 py-1.5 text-left font-medium';
const cell = 'px-2 py-1.5';

export default function Events() {
  const [type, setType] = useState('');
}
