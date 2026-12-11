# YKK Nhon Trach Digital Twin

**3D Manufacturing Visualization & Simulation Platform**

> **Independent demonstration.** This is not an official YKK system. It has no connection to any YKK system, equipment or data. Layouts, machines, identifiers, capacities and metrics are simulated. See [FACTORY_ASSUMPTIONS.md](FACTORY_ASSUMPTIONS.md).

A local web application that shows a conceptual zipper factory in 3D and simulates how it runs. You can walk from the whole complex down to a single weaving machine, stop it, and watch the alarm, the OEE and the downstream departments react. Every pallet, roll and cart you see moving is a batch that the simulation is tracking, and any of them can be traced back to its raw material.

## Quick start

You need Node.js 20.19 or newer. Everything runs on your own computer.

```bash
npm install
npm run setup     # creates the local SQLite database and simulates 24 hours of history
npm run dev
```

Open **http://127.0.0.1:5173**.

Updating from an earlier version: stop the app, then run `npm run db:generate` and `npm run db:migrate`. Your existing data is kept.

<details>
<summary><b>If <code>npm run setup</code> fails with "self-signed certificate in certificate chain"</b></summary>

Prisma downloads its database engine on first use. Behind a company proxy, Node needs to trust the same certificates as Windows or macOS. This keeps certificate checking on:

```powershell
# PowerShell
$env:NODE_OPTIONS = '--use-system-ca'; npm run setup
```

```bash
# bash
NODE_OPTIONS=--use-system-ca npm run setup
```

The flag needs Node 22.15, 23.8 or newer. It is only needed once.

</details>

## A five-minute tour

The 3D view takes most of the screen. Five items on the left lead everywhere else: **Factory**, **Production**, **Logistics**, **Analytics** and **More**. Hover over any icon for its name.

1. Click **Factory 2** in the scene, then **Enter**.
2. Choose **Floor 2** in the location bar at the top left, then **Weaving**.
3. Click a weaving machine. A small card shows its status, OEE, rate and alarm. **Details** opens the rest in six tabs.
4. Press **Fail**. The machine stops moving, its beacon turns red, and a critical alarm appears at the top.
5. Watch its rate drop to zero and its OEE fall. Buffers hide a short stop from downstream departments; a longer one reaches them.
6. Open **More > Alarms** and press **Locate** to return to the machine.
7. Press **Recover** on the card. Production resumes and the alarm resolves. **Esc** closes the details, then the card.

### Following the material

1. Press **Material flow** in the toolbar at the bottom, then **Live**. The buildings open up and show every batch on the move.
2. Open **Production > Batches** and filter by material. Select a batch, then **Locate**.
3. Click any goods in the scene to see what they are, where they came from and where they go next. The batch page draws the whole family tree.
4. Use **More > Simulation Lab** to run *Weaving Machine Failure* live with six machines, at 5x. Watch **Production > Stock**: the stocks behind weaving drain one after another, and the departments that rely on them stop in turn.
5. Switch on **Bottlenecks** in the toolbar to see which stages hold up production and why.
6. Stop the scenario and watch the stocks fill again.

## What is in it

| Section | Pages | What you can do |
|---|---|---|
| Factory | 3D view | Enter buildings, switch floors, select machines, show material flow and bottlenecks, change the camera, lighting and graphics |
| Production | Flow, Machines, Batches, Stock, Events | Coil, Vislon and Metal routes with live status, every machine by status, batch tracking and tracing both ways, stocks that run short, the event log |
| Logistics | Fleet, Storage | Totals for the fleet, traffic per floor, lifts and busy stations; rack occupancy, crane movements and stock for three automated stores |
| Analytics | KPIs, Material, Bottlenecks | Output, OEE, downtime causes and energy over 1 to 24 hours; stocks, work in progress and lead time; the stages that hold up production, and the balance of each department: what it makes against what it could make and what the next one could use, its stock, waiting and time to a shortage |
| More | Alarms, Maintenance, Insights, Simulation Lab, Layout Editor, Settings, About | Acknowledge and locate alarms, plan maintenance, rule-based findings (no AI service), nine what-if scenarios, move machines, simulation and display settings |

The top bar shows output, OEE, running machines and active alarms, and starts, pauses, resets and speeds up the simulation. At 1x, one real second is 30 simulated seconds.

The interface works from 1366 x 768 up. On narrower screens the navigation moves to the bottom and the machine card opens from below. Animations follow the system setting for reduced motion.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Server on port 4000 and web app on port 5173, both reloading on change |
| `npm run build` | Type check, then build the web app |
| `npm start` | Serve the built app and the API together on http://127.0.0.1:4000 |
| `npm test` | Run the tests once |
| `npm run typecheck` | Strict TypeScript check of all three packages |
| `npm run lint` / `npm run format` | ESLint / Prettier |

## Technology

| Part | Built with |
|---|---|
| Web | React 19, TypeScript, Vite, Three.js with React Three Fiber and Drei, Tailwind CSS, Zustand, Recharts, Framer Motion, Lucide |
| Server | Node.js, Fastify, WebSocket |
| Data | SQLite through Prisma |
| Quality | Vitest, ESLint, Prettier |

No cloud service, paid API or downloaded 3D asset is used. Fonts are bundled, and machine models and textures are generated in code.

## Database

SQLite, in one file: `apps/server/prisma/twin.db`. The location is set by `DATABASE_URL` in `apps/server/.env`.

| Command | Purpose |
|---|---|
| `npm run db:generate` | Generate the database client |
| `npm run db:migrate` | Create the tables, or bring an existing database up to date without losing data |
| `npm run db:seed` | Fill in the factory structure and 24 hours of simulated history |
| `npm run setup` | All of the above |

Changes to the tables are in [migrations](apps/server/prisma/migrations). Databases made before migrations existed are recognised and upgraded.

To start over, press the reset button in the top bar. To rebuild from nothing, stop the server, delete `twin.db` and run `npm run setup`.

The schema is in [schema.prisma](apps/server/prisma/schema.prisma). The simulation state is saved regularly, so it continues where it stopped after a restart.

## Architecture

```
packages/shared     Factory definition, process graph, OEE maths and types, used by both sides
apps/server         Simulation engine, REST API, WebSocket feed, database
apps/web            React interface and 3D scene
```

```
 engine (pure, deterministic)  ->  runtime (500 ms loop)  ->  WebSocket  ->  browser
                                        |
                                        +->  SQLite  ->  REST  ->  charts and history
```

- **The server owns every number.** The browser displays what it receives and never generates a production metric.
- **The engine is pure and seeded.** It does no input or output, so it can be tested directly and copied. The Sim Lab uses this: it runs two copies forward with identical random events, so any difference comes from the scenario.
- **Material really flows.** Stages pull from finite buffers. A stopped loom starves dyeing only once the buffers between them run out.
- **Nothing moves by itself in 3D.** The server drives every vehicle, lift, crane and job. The browser only fills in between two messages, and stops when the simulation does.
- **Connection loss is visible.** The app keeps the last state, stops all motion, shows a banner and reconnects by itself.

### How material is modelled

| Thing | Meaning |
|---|---|
| Batch | A quantity of one material, with a status and a place. Fourteen material types, from yarn to packaged zippers |
| Job | One machine making one batch. It starts when at least half a batch of input is there and the output has room. The input is reserved at the start and used up at the end |
| Transport | A batch on its way between two machines, in as many trips as its containers need. It takes simulated time, and waits if its destination is full |
| Vehicle | One of 60 carts, yard shuttles and forklifts, with a fixed size and capacity. It drives on floors and the ground, and changes floors only in a goods lift |
| Buffer | The stock between two stages. It is the sum of its batches, so the two can never disagree |
| Link | How much of one batch went into another. Tracing follows these links |

In every step of 15 simulated seconds the engine updates machines, then transports, then the jobs of each stage, then cranes and the truck. Inputs are taken oldest first, though a machine prefers those already beside it. Nothing is made without input, no stock goes below zero, and a machine that is faulty or in maintenance makes no progress. The same seed always gives the same result.

Recipes, batch sizes and stocks are in [process.ts](packages/shared/src/process.ts) and [flow.ts](packages/shared/src/flow.ts); transport times are in [transport.ts](packages/shared/src/transport.ts).
