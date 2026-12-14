import { LOOP_MS, type Order, Runner } from './runner';

/* The simulation runs beside the page, so that working out a step never holds up the picture. */
const runner = new Runner((message) => postMessage(message));
onmessage = (e: MessageEvent<Order>) => runner.order(e.data);
runner.publish('snapshot');
setInterval(() => runner.tick(), LOOP_MS);
