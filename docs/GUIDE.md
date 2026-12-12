# YKK Nhon Trach Digital Twin

**3D Manufacturing Visualization & Simulation Platform**

> **Independent demonstration.** This is not an official YKK system. It has no connection to any YKK system, equipment or data. Layouts, machines, identifiers, capacities and metrics are simulated. See [FACTORY_ASSUMPTIONS.md](../FACTORY_ASSUMPTIONS.md).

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

## Deploying to Render

[render.yaml](../render.yaml) describes the service. In the [Render dashboard](https://dashboard.render.com), choose **New > Blueprint**, connect this repository and press **Deploy Blueprint**. Every push to `main` deploys again.

Know before you share the address:

- **There is no sign-in.** Anyone with the address can stop machines, change the layout and reset the simulation.
- **The free plan forgets.** It sleeps after 15 minutes without visitors, and starts again from the data made during the build. [render.yaml](../render.yaml) says how to keep the data on a paid plan.
- **The free plan is slow.** With a tenth of a processor the simulation can fall behind real time, and the Simulation Lab or a reset can hold up the app for minutes. A plan with a whole processor should not have this problem.
- **The live feed uses data:** about 70 kB a second for each open browser tab, compressed.

| Variable | Purpose |
|---|---|
| `LISTEN_HOST` | Address to listen on. The default, `127.0.0.1`, only accepts connections from the same computer |
| `PORT` | Port to listen on. The default is 4000, and Render sets its own |
| `ALLOWED_ORIGINS` | More web addresses that may open the live feed, separated by commas, such as `https://twin.example.com`. Needed for a custom domain; Render's own address is let in already |
| `DATABASE_URL` | Where the database is. The default is `file:./twin.db` in `apps/server/prisma` |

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

Changes to the tables are in [migrations](../apps/server/prisma/migrations). Databases made before migrations existed are recognised and upgraded.

To start over, press the reset button in the top bar. To rebuild from nothing, stop the server, delete `twin.db` and run `npm run setup`.

The schema is in [schema.prisma](../apps/server/prisma/schema.prisma). The simulation state is saved regularly, so it continues where it stopped after a restart.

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

Recipes, batch sizes and stocks are in [process.ts](../packages/shared/src/process.ts) and [flow.ts](../packages/shared/src/flow.ts); transport times are in [transport.ts](../packages/shared/src/transport.ts).

### How things move

- **Vehicles** have the dimensions in [vehicles.ts](../packages/shared/src/vehicles.ts) and are never scaled. A larger load shows as more containers on the deck; what does not fit waits for another trip. [nav.ts](../packages/shared/src/nav.ts) plans each route around machines, walls and fixtures, through doors, lanes and lifts. If there is no route, the vehicle stops, its status becomes BLOCKED, and the reason appears in the batch card and in the event list. It tries again every simulated minute, so moving the obstacle in the layout editor frees it.
- **Traffic** is managed centrally on the server ([fleet.ts](../apps/server/src/engine/fleet.ts), [traffic.ts](../apps/server/src/engine/traffic.ts)). Before a vehicle sets off, it reserves the floor it will cover, for the time it will be there, all the way to its parking bay. A plan that would touch anybody else's reservation is not accepted: the vehicle waits where it may, as close as possible to what it waits for. This one rule gives collision avoidance, following distance, crossings that are used one at a time, queues at stations and lifts, and no circular waiting. Loading stations and lifts are taken one vehicle at a time, in the order their reservations were made. A load goes to a free vehicle of the right kind that is near; the longer it waits, and if a machine stands still for it, the further a vehicle comes for it. Waiting vehicles look for a better plan regularly. If no plan fits, as after every vehicle was stopped where it was, they go on one after the other; one that has been stuck for a few minutes moves a little way on along an aisle, so that a neighbour has room to turn, but never so as to stop at an angle in a corner. What a vehicle reserves always covers the whole vehicle. Vehicles turn on the spot only where the floor around them is free.
- **Automatic doors** close the buildings: sliding doors, rolling shutters and sectional doors, each with its own invented opening, closing and hold-open times ([nav.ts](../packages/shared/src/nav.ts), `DOORS`). The server owns their state: CLOSED, OPENING, OPEN, CLOSING, BLOCKED (held open by a vehicle standing in it) or FAULT. A vehicle's reservation includes the approach, the doorway and the way out; the door starts opening early enough to be fully open when the vehicle reaches it, slows the vehicle near it, lets one vehicle through at a time, stays open while anybody is in it and for its hold time after, and starts closing again only then. A vehicle that comes while it closes makes it open again. **Simulate fault** on the door card asks which fault to simulate: motor failure, power failure or a jammed door leave the leaves where they are; a sensor failure opens the door fully and keeps it open (fail safe). Vehicles that can still stop short do so and plan again, another way if there is one, else they wait at home and their transports say why. A vehicle that has nowhere to stop without blocking another for good (vehicles cannot back up) is stopped in an emergency if the plans of the others allow; otherwise it passes only through an opening its size clears, and the door opens for it first if it must (the safety interlock). No vehicle is ever in a doorway that the opening does not clear. **Recover** releases everything held up. Only the simulation is affected.
- **Doors are built in their own frame** ([doors.ts](../packages/shared/src/doors.ts)): origin in the middle of the doorway at floor level, +x out of the building, +z along the wall. The walls have real openings where the doors are, the leaves run inside the doorway that traffic reserves, and each kind moves like the real thing without stretching: sliding leaves on a rail, the slats of a shutter winding onto a drum in its housing, the sections of a sectional door hinged to each other on curved tracks ([doorMotion.ts](../apps/web/src/scene/building/doorMotion.ts)). The opening that the drawn leaves leave is the one the server lets vehicles through (`doorClearance`). Safety sensors see who comes up to the door, who is in the doorway and who drives away; the door card shows them as the door is drawn, and the door never closes while a vehicle is in it.
- **Goods lifts** carry a vehicle in steps: it drives on, no faster than it drives anywhere, the gate shuts, the platform travels with the vehicle standing on it, the gate opens, the vehicle turns round on the platform and drives off. A ride takes as long as before; what the vehicle holds while it gets on and off follows these steps.
- **The browser plays this back.** Each message carries a few samples per vehicle; the browser shows them on one clock for all vehicles, so two vehicles on the screen are never closer than on the server. Pausing stops them; at 2x and 5x more ground is covered per message.
- **Presses** and other machines that work in strokes follow the progress of their job on the server. Each press is drawn with its tool face at the origin, so the end of the stroke is exactly where the face meets the workpiece; see `press` in [types.ts](../apps/web/src/scene/machines/types.ts). Every pose is calculated from the rest position, so nothing can drift. The reusable movements are in [motion.ts](../apps/web/src/scene/machines/motion.ts).
- **Machines turn what comes in into what goes out.** Lids, loaders, arms, pushers, hoists and flaps go through a fixed sequence of poses in each cycle (`keyed`), and rollers and reels that feed material turn exactly as far as it moves (`turning`). Conveyor belts, webs and the goods on them move in the same steps. A part is always somewhere: a slider goes from the feeder into a nest, under the presses, by arm onto the belt; a carton is folded up from a flat blank, filled, closed and taped while it stands under the machine that does it; a reel of tape waits in the dyeing machine's store, goes into the vessel, and stands on the rack until the next batch has to be put there. Goods stay in the machine between two jobs, and they appear or disappear only where they are handed over or inside a housing. All of it follows the share of the job that the server reports, so it stops with a fault, maintenance, a pause or a shortage, and goes on from the same place. Where goods come in, are worked on and go out is written in each model as `ports`. What a machine does at a given point of its cycle (loading, positioning, processing, checking, unloading) is written once, in [phases.ts](../apps/web/src/scene/machines/phases.ts); it is what the debug view shows.
- **Rejects are decided by the server.** Each machine reports how much it made and how much of that was good. At the seven inspection stages the 3D view turns the difference into mechanisms that act ([quality.ts](../apps/web/src/scene/machines/quality.ts)): the slider inspection pushes a slider into the red bin, the bag sorter pushes a bag onto the reject chute, and the five web inspections mark the place (a label on tape, a pen mark on coil and Vislon chain, a stamp on metal chain) and wind the mark onto the reel. One drawn reject stands for several rejected units (`REJECT_UNIT`), because what is seen in a machine is a sample of what goes through it. At most three wait to be drawn, so after a fast stretch not every one is shown. The browser never decides that something is bad.
- **Small parts are drawn together.** Paint, metal, dark and fabric surfaces that belong to one moving part are merged into one draw call ([solid.ts](../apps/web/src/scene/materials/solid.ts)); the look is the same.
- **Far away, machines are drawn simplified.** Groups of machines more than 38 m from the camera use the model of the LOW preset; it is built the first time it is needed.
- **Storage cranes** follow the progress of the movement on the server; see [crane.ts](../apps/web/src/scene/warehouse/crane.ts).

**Debug view.** With `npm run dev`, add `?debug` to the address of the web app for a panel that shows machine pivots, local axes, bounding boxes, waypoints, navigation paths, floor elevation with obstacles, vehicle bounds and press stroke limits, lists the cycle phase, batch and last rejects of the selected machine, and checks that every vehicle is on the ground. It is not part of the normal interface or of the production build.

**What is kept.** Batches, their links and the chart samples for two simulated days; events, jobs and movements for eight simulated hours. A trace follows at most 14 batches per step, the largest first, so a widely shared batch does not show its whole family.

### Where to look

| To change | Edit |
|---|---|
| Buildings, departments, machines | [plant.ts](../packages/shared/src/plant.ts) |
| Process stages, buffers, warehouses | [process.ts](../packages/shared/src/process.ts) |
| Scenarios | [scenarios.ts](../packages/shared/src/scenarios.ts) |
| Simulation behaviour | [engine.ts](../apps/server/src/engine/engine.ts) |
| Batches, jobs and transport | [engine/flow.ts](../apps/server/src/engine/flow.ts) |
| Vehicles and lifts | [engine/fleet.ts](../apps/server/src/engine/fleet.ts) |
| Reservations of floor space | [engine/traffic.ts](../apps/server/src/engine/traffic.ts) |
| Navigation and the interface | [nav.ts](../apps/web/src/nav.ts), [components](../apps/web/src/components) |
| Shortages, bottlenecks and flow figures | [engine/flow-view.ts](../apps/server/src/engine/flow-view.ts) |
| Goods in the 3D view | [scene/flow](../apps/web/src/scene/flow) |
| Machine appearance | [scene/machines](../apps/web/src/scene/machines) |
| Building exteriors and interiors | [scene/building](../apps/web/src/scene/building) |
| Lighting, sky and grounds | [scene/environment](../apps/web/src/scene/environment) |
| Camera views | [views.ts](../apps/web/src/scene/camera/views.ts) |

After changing `plant.ts` or `process.ts`, run `npm run db:seed` and reset the simulation.

## Factory structure

| Building | Floor | Department | Machines |
|---|---|---|---|
| Factory 1 | 1 | Slider Manufacturing | 8 |
| | 1 | Automated Warehouse | 1 crane |
| Factory 2 | 1 | Dyeing | 7 |
| | 1 | Tape & Chain Storage | 1 crane |
| | 2 | Weaving | 9 |
| Factory 3 | 1 | Coil Fasteners | 4 |
| | 1 | Metal Fasteners | 4 |
| | 1 | Packing | 6 |
| | 1 | Shipping Warehouse | 1 crane |
| | 2 | Coil Fasteners | 4 |
| | 2 | Vislon Fasteners | 5 |

50 machines in total. The buildings and departments come from the project brief; everything else is invented.

## Simulation assumptions

- Time advances in steps of 15 simulated seconds. Headline figures cover the last 60 simulated minutes.
- Machines fail at random, according to invented failure and repair times. A failure you trigger yourself lasts until you recover it.
- Acknowledging an alarm does not repair anything.
- OEE is availability x performance x quality. Departments make different units, so counts are converted to ideal machine-minutes before being combined. Planned maintenance and offline time are not counted as planned production time; waiting for material is lost availability. Cranes are left out of factory OEE.

The full list, including what is unverified, is in [FACTORY_ASSUMPTIONS.md](../FACTORY_ASSUMPTIONS.md).

## Using the 3D view

The toolbar at the bottom of the 3D view has, from the left: reset camera, top view, isometric view, floor, building cutaway, material flow, bottlenecks, labels, lighting and graphics quality.

| To | Do this |
|---|---|
| Look inside a building | Select it, then **Enter**. The roof lifts away |
| Keep the walls as a transparent shell | **Building cutaway**, while inside |
| Go to another floor | The floor buttons in the location bar, or **Floor** in the toolbar |
| Browse every department and machine | The list button at the left of the location bar |
| Move close to a machine | Double-click it |
| See what a machine does | Select it, then **Input**, **Process** or **Output** in its card. **Overview** goes back to the whole machine |
| Return to the standard view | **Reset camera** |
| See what moves between departments | **Material flow**. *Overview* shows the whole network, *Route* one product, *Live* every batch, with filters. From outside, the buildings open up |
| Follow a batch | Click it, or find it under **Production > Batches** |
| Find what holds up production | **Bottlenecks** |
| Change the light | **Lighting**: Day, Night or Inspection (bright and even, with soft shadows) |
| Close what is open | **Esc** |

Goods are coloured blue (raw), cyan (intermediate), green (finished), orange (waiting or blocked) or red (rejected) while material flow is on; hover over the colours for their meaning. These are views only. They do not change production.

Machine status is always shown as an icon with a word: Running (green), Idle (yellow), Warning (orange), Fault (red), Maintenance (blue), Offline (grey).

### Graphics presets

| Preset | What changes |
|---|---|
| LOW | No shadows, simpler models and surfaces, lower resolution |
| MEDIUM (default) | Soft shadows |
| HIGH | Adds ambient occlusion, bloom, sharper shadows and the most detailed models |

Measured on one computer (Intel integrated graphics, 1600 x 900 window, headless Edge), across the overview, every floor, live tracking and a machine close-up: LOW 98 to 137 frames per second, MEDIUM 71 to 114, HIGH 37 to 51. These were taken before vehicles, lifts and cranes were reworked; measured side by side on the overview, the weaving floor and the packing floor, the present version was 0 to 10% slower. One MEDIUM run dropped to 49 on the weaving floor. Another program was using most of the graphics processor at the time, so these are probably low. If HIGH is not smooth, use MEDIUM.

## API

Base address `http://127.0.0.1:4000/api`. JSON throughout. Errors return a suitable status code and `{ "error": "message" }`.

| Method and path | Purpose |
|---|---|
| `GET /health` | Server status and the simulated time |
| `GET /factory` | The whole structure in one response |
| `GET /buildings`, `/floors`, `/departments`, `/lines` | Parts of the structure |
| `GET /machines`, `/machines/:id` | Machines with live state; one machine with its history |
| `POST /machines/:id/actions` | `{ "action": "fail" \| "warn" \| "recover" \| "offline" }` |
| `POST /doors/:id/actions` | `{ "action": "fault" \| "recover", "fault"?: "MOTOR_FAILURE" \| "SENSOR_FAILURE" \| "DOOR_JAMMED" \| "POWER_FAILURE" }`, on the simulated door only (default `MOTOR_FAILURE`). `409` if it is already in that state |
| `GET /analytics?type=&id=&range=` | Dashboard data. `range` is 30 to 2880 minutes |
| `GET /oee?type=&id=` | Current OEE |
| `GET /insights` | Current findings |
| `GET /alarms?status=&limit=` | `status` is `ACTIVE`, `ACKNOWLEDGED` or `RESOLVED` |
| `POST /alarms/:id/acknowledge` | Acknowledge an alarm |
| `GET`, `POST /maintenance` | List or create tasks |
| `PATCH /maintenance/:id` | Edit a task |
| `POST /maintenance/:id/start`, `/complete`, `/cancel` | Progress a task |
| `GET /inventory`, `/inventory/movements`, `/warehouses` | Stock, crane movements, warehouse definitions |
| `GET /flow` | Everything in motion: batches, transports, queues, stocks, doors, bottlenecks and the balance of each department |
| `GET /flow/history?range=` | Samples for the flow charts. `range` is 30 to 2880 minutes |
| `GET /flow/events?type=&machineId=&batchId=&limit=` | Production events, newest first |
| `GET /flow/jobs?machineId=` | Recent production jobs |
| `GET /batches?search=&status=&material=&product=&departmentId=&all=&limit=` | Find batches. `all=true` includes those that are used up |
| `GET /batches/:id` | One batch with its history and trace |
| `GET /vehicles` | The fleet, and the route each vehicle is following |
| `GET /materials` | Material types and the bill of materials |
| `GET /routes`, `PUT`, `DELETE /routes/:id` | Product routes. `DELETE` restores the default |
| `GET`, `PUT`, `DELETE /layout` | Machine positions. `DELETE` restores defaults, optionally for one `?floorId=` |
| `GET`, `POST /simulation` | `{ "action": "start" \| "pause" \| "resume" \| "reset" }` or `{ "action": "speed", "speed": 1 \| 2 \| 5 }` |
| `GET /scenarios`, `/scenarios/runs` | Available scenarios; recent comparisons |
| `POST /scenarios/:id/compare` | Calculate the effect without changing the live plant |
| `POST /scenarios/:id/apply` | Run a scenario live |
| `DELETE /scenarios/active` | Stop the live scenario |

For example:

```bash
curl -X POST http://127.0.0.1:4000/api/machines/WVG-01/actions -H "content-type: application/json" -d '{"action":"fail"}'
```

**Live feed:** `ws://127.0.0.1:4000/ws` sends one `{ "type": "snapshot", "data": … }` on connection, then `{ "type": "tick", "data": … }` as the simulation advances. The shape of `data` is `LiveState` in [types.ts](../packages/shared/src/types.ts).

There is no sign-in, so the server accepts connections from your own computer only. Do not expose it to a network.

## Testing

```bash
npm test
```

508 automated tests cover the OEE maths, layout validation, routes and navigation, the simulation engine (including batches, vehicles, traffic between them, automatic doors and their faults, department balance, shortages, traceability, failures and scenarios), the REST API, the logic behind the 3D view (model sizes, press strokes and alignment, the sequence of every mechanism, feeds and belts that move as far as the goods on them, crane movements, animation following the server, where goods stand and travel, where they enter and leave machines, and camera positions, door states as shown and labels kept clear of panels, wall openings, door frames and leaves that keep their size, the opening each leaves, the loom kept in step and rollers turning with their webs, goods that never appear or vanish in the open, batches that change hands once, rejects that follow the count of the server, and the phases of a cycle) and the screens around it: navigation, the machine card, the door card, the KPIs, the toolbar, Material Flow and the simulation controls, run in a simulated browser (jsdom). The 3D picture itself is not tested automatically; check it with the tour above.

On Windows, run the tests from a folder path that starts with a capital drive letter (`C:`). With `c:`, Vitest can fail with "Cannot read properties of undefined".

## Connecting it to something real

Not included, and not to be attempted without the plant owner's permission. If it were wanted:

- **Equipment data.** Replace the engine with a service that reads OPC UA or MQTT and produces the same `LiveState`. The interface would not need to change.
- **Planning and maintenance systems.** Feed orders into demand, and maintenance tasks into the existing table.
- **Larger history.** Prisma supports PostgreSQL by changing the provider in the schema.
- **More than one user.** Sign-in, roles and encrypted connections would have to be added first.

Keep any such connection read-only. The actions in this app are simulation controls and were not designed to command equipment.
