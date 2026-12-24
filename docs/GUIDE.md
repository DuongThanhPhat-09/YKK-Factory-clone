# YKK Nhon Trach Digital Twin

**3D Manufacturing Visualization & Simulation Platform**

> **Independent demonstration.** This is not an official YKK system. It has no connection to any YKK system, equipment or data. Layouts, machines, identifiers, capacities and metrics are simulated. See [FACTORY_ASSUMPTIONS.md](../FACTORY_ASSUMPTIONS.md).

A zipper factory in miniature, in 3D, to look at and walk around in. Machines work, people look after them, carts and forklifts carry what they make, cranes fill and empty the stores, and trucks come and go. It runs in the browser: there is no server to start and no database to set up.

There is also a [full version](#the-full-version-with-a-server) with a server, for production figures, alarms, maintenance, tracing and what-if scenarios. It is the app as it was before V4.0.

## Quick start

You need Node.js 20.19 or newer.

```bash
npm install
npm run dev
```

Open **http://127.0.0.1:5173**.

## Looking around

| Page | What it shows |
|---|---|
| **Factory** | The 3D view. Click a building, then **Enter**; click machines, workers, doors, vehicles' loads and goods |
| **Processes** | How a coil, Vislon or metal zipper is made, step by step. Click a step to see it at work |
| **Warehouse** | What is on each place of the racks, what the crane is doing, and the trucks at the docks |
| **Settings** | Graphics, lighting, labels, sound, speed, tour, start again |

Good places to start:

- **Factory tour** (the clapperboard in the toolbar): three minutes through every department. Pause or stop it at the top of the view; moving the camera by hand stops it too.
- **Factory 3, outside:** forklifts bring pallets through the big door, and trucks take them up on their tail lifts and leave.
- **Factory 1, outside:** trucks bring raw material the same way in reverse.
- **Any warehouse:** choose it in the list at the left of the location bar and watch the crane.
- **A dyeing machine, a molding machine or the slider inspection:** select it, then **Process**.

**Sound** is off until you switch it on, in the toolbar or in Settings. It is calculated in the browser: there are no sound files.

The clock in the top bar pauses, goes at 1x, 2x or 5x, and starts again. At 1x, one real second is 3.75 simulated seconds. [Using the 3D view](#using-the-3d-view) explains the toolbar.

## How the visual simulation works

```
 packages/shared/src/engine   the simulation: machines, batches, vehicles, doors, lifts, cranes, trucks
        |
 apps/web/src/sim/worker.ts   runs it twice a second, beside the page
        |
 apps/web/src/show, scene     draws it
```

- **One clock.** Everything on screen follows the same simulated time. Pausing stops all of it. While the browser tab is hidden, nothing is calculated.
- **The same engine as the full version,** so goods, vehicles, doors and lifts behave as they do there: nothing is made without input, no vehicle drives through another, and doors are open before a vehicle reaches them. It starts in its *show* mode (`SimulationEngine.create(seed, true)`), which leaves out faults, wear, alarms, orders, OEE and history.
- **Two kinds of time.** The simulation counts minutes: a job, a trip, a truck at the dock. At 1x a simulated minute takes 16 seconds to watch, so that a cart goes about as fast as a cart does, and somebody walks at 1.25 m/s. Machine strokes are repeated within a job so that a press still works at the pace of a press ([drive.ts](../apps/web/src/scene/machines/drive.ts), `tempo`). Nothing is slowed down on its own: people, vehicles, doors, cranes and machines share the one clock.
- **People** ([people.ts](../packages/shared/src/people.ts), [crew.ts](../packages/shared/src/engine/crew.ts)). Fourteen made-up workers each go round their own list of tasks: look at a machine, carry a box, pack, stand by, take a break. They keep to painted walkways and cross where the crossings are. Before somebody sets off, the whole way is booked in the same timetable the vehicles use, so nobody meets a vehicle and nobody waits in a circle. Whoever has to wait waits at the kerb, and after a few seconds vehicles make way.
- **How people move** ([pose.ts](../apps/web/src/scene/people/pose.ts)) is worked out from the moment alone, so pausing freezes it and a higher speed only plays it faster. Feet are put down at places along the way and stay there until they are lifted, two steps to 1.24 m, so they never slide; on a ramp they follow its height. People slow down before a corner, look into it first, and turn on the spot one foot after the other. Each activity is a sequence: taking a box from a table and putting it down ([acts.ts](../apps/web/src/scene/people/acts.ts)), looking a machine over at fixed points beside it ([anchors.ts](../apps/web/src/scene/people/anchors.ts)), packing (a product comes onto the tray from the packing machine's side, is looked at and put into the carton, the flaps are pressed down, the full carton is pushed aside and an empty one pulled in, and the packer stands ready), standing by with small shifts of weight, and sitting on a bench. One goes over into the next in 0.28 s. Packing follows the packing machine beside the table: a round has a product only if that machine is working on a job, and is not stopped, when the round begins; otherwise the packer stands ready and now and then looks over at it. A round that has begun is always finished. Packing is still a picture: it does not count stock. A rigged GLB can take the place of the built-in figure: see [asset.ts](../apps/web/src/scene/people/asset.ts).
- **Floors are ready before they are needed** ([floors](../apps/web/src/scene/floors)). All five are built once, in the background after the page has loaded, and kept hidden until they are shown; their floor markings are painted in a web worker and packed into a compact texture format where the graphics card supports it. A change of floor is a camera move of 0.6 to 1.2 s ([glide.ts](../apps/web/src/scene/camera/glide.ts)) that the stage ([stage.ts](../apps/web/src/store/stage.ts)) runs through IDLE, PREPARING, TRANSITIONING and COMPLETED. A new request takes the place of the one under way, at any moment. If a floor is not ready yet, *Preparing…* shows until it is; while another graphics quality is made ready, *Preparing graphics…* shows in the same place, and the picture can be moved about meanwhile.
- **The same start every time.** There is no chance involved that is not fixed by the seed.
- **Stores that stay filled.** Each item has a level it is aimed at, which slowly rises and falls ([show.ts](../packages/shared/src/engine/show.ts), `SHOW_LEVELS`). Machines work a little faster when the stock they fill is low and slower when it is high, trucks with raw material are sent for what is furthest below its aim, and finished goods leave when there are enough. Nothing is put into a rack or taken out of it in any other way than by the crane. The levels are fictional: 50 to 70 % for Factory 1, 55 to 75 % for Factory 2 and 60 to 80 % for Factory 3.
- **Trucks** ([yard.ts](../packages/shared/src/engine/yard.ts), [trucks.ts](../packages/shared/src/trucks.ts)) have two bays at each dock and carry four pallets. One sets off only if it keeps clear of every other truck on its whole way.

| To change | Edit |
|---|---|
| How full the stores are | `SHOW_LEVELS` in [show.ts](../packages/shared/src/engine/show.ts) |
| How busy the factory is | `TAKT` in the same file |
| Where trucks drive and how long things take | [trucks.ts](../packages/shared/src/trucks.ts) |
| Who works where, on which rounds, and the walkways | `PEOPLE` and `WALKS` in [people.ts](../packages/shared/src/people.ts) |
| How fast time goes at 1x | `CALM_TICK_MIN` in [state.ts](../packages/shared/src/engine/state.ts) |
| The way of the tour | `KEYS` in [tour.ts](../apps/web/src/scene/camera/tour.ts): a test checks that it keeps clear of everything |
| The sounds | `RECIPES` in [synth.ts](../apps/web/src/audio/synth.ts) |
| The four pages | [apps/web/src/show](../apps/web/src/show) |

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | The visual simulation on port 5173 |
| `npm run build` | Type check, then build it into `apps/web/dist`: plain files that any web server can serve |
| `npm run preview` | Look at what was built |
| `npm run dev:server` | The full version: server on port 4000, web app on port 5173 |
| `npm run build:server` | Type check, then build the web app of the full version |
| `npm start` | Serve what was built last, and the API, on http://127.0.0.1:4000 |
| `npm test` | Run the tests once |
| `npm run typecheck` | Strict TypeScript check of all three packages |
| `npm run lint` / `npm run format` | ESLint / Prettier |

## Going back

Nothing of the earlier version was removed, so there are two ways back.

- **The full version beside the new one:** `npm run dev:server`, or `npm run build:server` and `npm start`. Same pages and same database as before.
- **The code as it was:** `git checkout fdac2312` (V3.6).

What the move to the browser still leaves to be done, once the full version is no longer wanted: delete `apps/server`, the pages in `apps/web/src/modules` with `App.tsx`, `api.ts` and the components only they use, the packages Fastify, Prisma and Recharts, and `render.server.yaml`. Until then they are only used by the full version. The page that visitors load contains none of them.

---

# The full version, with a server

Walk from the whole complex down to a single weaving machine, stop it, and watch the alarm, the OEE and the downstream departments react. Every pallet, roll and cart you see moving is a batch that the simulation is tracking, and any of them can be traced back to its raw material.

## Setting it up

Everything runs on your own computer.

```bash
npm install
npm run setup     # creates the local SQLite database and simulates 24 hours of history
npm run dev:server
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

## Deploying to Render

[render.yaml](../render.yaml) describes the service. In the [Render dashboard](https://dashboard.render.com), choose **New > Blueprint**, connect this repository and press **Deploy Blueprint**. Every push to `main` deploys again.

The blueprint makes a **static site**: Render builds the page once and hands out the files. The simulation runs in the visitor's browser, so there is no server that could go to sleep, and the first visit is as quick as any other.

If the demo still runs as a web service made from an earlier blueprint, see [Moving from the web service](#moving-from-the-web-service).

### Moving from the web service

Up to V4.7 the demo was a web service on the free plan. It slept after 15 minutes without visitors, and visitors could then get "502 Bad Gateway". Render cannot turn a web service into a static site, so the static site is a new service with an address of its own:

1. Sync the blueprint: open it in the Render dashboard and press **Manual Sync**, unless it has synced by itself after the push. This creates `ykk-factory-3d`.
2. Open the address of the new site and check that the factory appears.
3. Share the new address. The old service keeps running until you delete it under **Settings > Delete Web Service**. It is no longer in the blueprint, so Render does not make it again.

### The full version

The version with the API and the database needs a server. Its blueprint is [render.server.yaml](../render.server.yaml): enter that name as the **Blueprint Path** when you create the blueprint. The rest of this section is about the full version.

Know before you share the address:

- **There is no sign-in.** Anyone with the address can stop machines, change the layout and reset the simulation.
- **The free plan forgets.** It sleeps after 15 minutes without visitors, and starts again from the data made during the build. [render.server.yaml](../render.server.yaml) says how to keep the data on a paid plan.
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
packages/shared     Factory definition, process graph, simulation engine, OEE maths and types
apps/server         Runs the engine: REST API, WebSocket feed, database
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
| Vehicle | One of 62 carts, yard shuttles and forklifts, with a fixed size and capacity. It drives on floors and the ground, and changes floors only in a goods lift |
| Buffer | The stock between two stages. It is the sum of its batches, so the two can never disagree |
| Link | How much of one batch went into another. Tracing follows these links |

In every step of 15 simulated seconds the engine updates machines, then transports, then the jobs of each stage, then cranes and the truck. Inputs are taken oldest first, though a machine prefers those already beside it. Nothing is made without input, no stock goes below zero, and a machine that is faulty or in maintenance makes no progress. The same seed always gives the same result.

Recipes, batch sizes and stocks are in [process.ts](../packages/shared/src/process.ts) and [flow.ts](../packages/shared/src/flow.ts); transport times are in [transport.ts](../packages/shared/src/transport.ts).

### How things move

- **Vehicles** have the dimensions in [vehicles.ts](../packages/shared/src/vehicles.ts) and are never scaled. A larger load shows as more containers on the deck; what does not fit waits for another trip. [nav.ts](../packages/shared/src/nav.ts) plans each route around machines, walls and fixtures, through doors, lanes and lifts. If there is no route, the vehicle stops, its status becomes BLOCKED, and the reason appears in the batch card and in the event list. It tries again every simulated minute, so moving the obstacle in the layout editor frees it.
- **Traffic** is managed centrally on the server ([fleet.ts](../packages/shared/src/engine/fleet.ts), [traffic.ts](../packages/shared/src/engine/traffic.ts)). Before a vehicle sets off, it reserves the floor it will cover, for the time it will be there, all the way to its parking bay. A plan that would touch anybody else's reservation is not accepted: the vehicle waits where it may, as close as possible to what it waits for. This one rule gives collision avoidance, following distance, crossings that are used one at a time, queues at stations and lifts, and no circular waiting. Loading stations and lifts are taken one vehicle at a time, in the order their reservations were made. A load goes to a free vehicle of the right kind that is near; the longer it waits, and if a machine stands still for it, the further a vehicle comes for it. Waiting vehicles look for a better plan regularly. If no plan fits, as after every vehicle was stopped where it was, they go on one after the other; one that has been stuck for a few minutes moves a little way on along an aisle, so that a neighbour has room to turn, but never so as to stop at an angle in a corner. What a vehicle reserves always covers the whole vehicle. Vehicles turn on the spot only where the floor around them is free.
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
- **Racks show the stock, and only the stock.** Every place that the server says is taken holds one pallet, and an empty place stays empty ([stock.ts](../apps/web/src/scene/warehouse/stock.ts)). A pallet carries as many containers as its quantity fills, 6 to 12, of the same kind and size as on the vehicles ([loads.ts](../apps/web/src/scene/warehouse/loads.ts)). To change what is seen for a quantity, change `palletQty` in [process.ts](../packages/shared/src/process.ts) or `PER_CONTAINER` in [vehicles.ts](../packages/shared/src/vehicles.ts); [storage.ts](../packages/shared/src/storage.ts) works out the rest. Pallets more than 9 m from the camera, and all of them at LOW quality, are drawn with a simpler model of the same size and colour. The stacks of empty pallets behind the racks are part of the building and not stock. When a store has none of an item, the Storage page and the details of the store say why.

**Debug view.** With `npm run dev` or `npm run dev:server`, add `?debug` to the address of the web app for a panel that shows machine pivots, local axes, bounding boxes, waypoints, navigation paths, floor elevation with obstacles, vehicle bounds and press stroke limits, lists the cycle phase, batch and last rejects of the selected machine, and checks that every vehicle is on the ground. It is not part of the normal interface or of the production build.

**What is kept.** Batches, their links and the chart samples for two simulated days; events, jobs and movements for eight simulated hours. A trace follows at most 14 batches per step, the largest first, so a widely shared batch does not show its whole family.

### Where to look

| To change | Edit |
|---|---|
| Buildings, departments, machines | [plant.ts](../packages/shared/src/plant.ts) |
| Process stages, buffers, warehouses | [process.ts](../packages/shared/src/process.ts) |
| Scenarios | [scenarios.ts](../packages/shared/src/scenarios.ts) |
| Simulation behaviour | [engine.ts](../packages/shared/src/engine/engine.ts) |
| Batches, jobs and transport | [engine/flow.ts](../packages/shared/src/engine/flow.ts) |
| Vehicles and lifts | [engine/fleet.ts](../packages/shared/src/engine/fleet.ts) |
| Reservations of floor space | [engine/traffic.ts](../packages/shared/src/engine/traffic.ts) |
| Navigation and the interface | [nav.ts](../apps/web/src/nav.ts), [components](../apps/web/src/components) |
| Shortages, bottlenecks and flow figures | [engine/flow-view.ts](../packages/shared/src/engine/flow-view.ts) |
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

This is the same in both versions, apart from what is marked as *full version*.

The toolbar at the bottom of the 3D view has, from the left: reset camera, top view, isometric view, factory tour (*visual simulation*), floor, building cutaway, material flow, bottlenecks (*full version*), labels, lighting, graphics quality and sound (*visual simulation*).

| To | Do this |
|---|---|
| Look inside a building | Select it, then **Enter**. The roof lifts away |
| Keep the walls as a transparent shell | **Building cutaway**, while inside |
| Go to another floor | The floor buttons in the location bar, or **Floor** in the toolbar |
| Browse every department and machine | The list button at the left of the location bar |
| Move close to a machine | Double-click it |
| Stop one machine | Click the red button on its control panel, or **Pause** in its card. Only that machine stops, where it is in its cycle, with the job and the material in it; the rest of the factory goes on. The button, or **Resume**, starts it again from there. The button lights up under the pointer and says what it will do, goes in when pressed and stays a little in while the machine is paused; holding it down does not turn the camera. With sound on, the machine runs down and comes back up instead of going quiet at once. Pausing the whole simulation keeps it paused, and so do changes of floor, building, quality, speed and light, the tour, the camera and sound; maintenance that falls due waits until it is started again, and a scenario does not break it. **Start again** in the top bar puts every machine back as at the start. Storage cranes have no such button |
| See what a machine does | Select it, then **Input**, **Process** or **Output** in its card. **Overview** goes back to the whole machine |
| Return to the standard view | **Reset camera** |
| See what a worker does (*visual simulation*) | Click them. The card shows a number, the activity and the department; the workers are made up. Someone behind a machine cannot be clicked through it: choose them under **Workers** in the card of their department, and a marker over their head shows where they are |
| Keep the picture smooth | **Adjust when slow**, under **Graphics quality**: when the picture stays below 27 frames a second for several seconds, shadows, distant detail and fans are cut back step by step, and come back when there is time to spare. Your own choice of quality stays the base. A change of quality, or leaving out the shadows, is drawn a moment after it is chosen: the shaders it needs are compiled first, while the picture goes on as it was |
| See what moves between departments | **Material flow**, for all products or one. In the *full version*, *Overview* shows the whole network, *Route* one product, *Live* every batch, with filters. From outside, the buildings open up |
| Follow a batch (*full version*) | Click it, or find it under **Production > Batches** |
| Find what holds up production (*full version*) | **Bottlenecks** |
| Change the light | **Lighting**: Day, Night or Inspection (bright and even, with soft shadows). Inside a building, daylight falls in through the windows by day, as slanting patches of sun crossed by the shadows of the window bars under the sunny wall and softer sky light under the other one, and lights machines and walls a little, warmer from the sunny side, so that the middle of a deep floor is its dimmest part; the ceiling lamps leave pools of light at night. Close to a machine, the light comes from over your shoulder |
| Close what is open | **Esc** |

Goods are coloured blue (raw), cyan (intermediate), green (finished), orange (waiting or blocked) or red (rejected) while material flow is on; hover over the colours for their meaning. These are views only. They do not change production.

Machine status is always shown as an icon with a word: Running (green), Idle (yellow), Warning (orange), Paused (amber, stopped by an operator), Fault (red), Maintenance (blue), Offline (grey).

The camera does not pass through walls, columns, machines or racks: backing away or turning around, it stops in front of them, and goes back to where it was asked to be once there is room. The preset views, the moves between them and the tour are not changed by this.

### Graphics presets

| Preset | What changes |
|---|---|
| LOW | No shadows, simpler models and surfaces, lower resolution |
| MEDIUM (default) | Soft shadows |
| HIGH | Adds ambient occlusion, bloom, sharper shadows and the most detailed models |

Measured on one computer (Intel integrated graphics, 1600 x 900 window, headless Edge), across the overview, every floor, live tracking and a machine close-up: LOW 98 to 137 frames per second, MEDIUM 71 to 114, HIGH 37 to 51. These were taken before vehicles, lifts and cranes were reworked; measured side by side on the overview, the weaving floor and the packing floor, the present version was 0 to 10% slower. One MEDIUM run dropped to 49 on the weaving floor. Another program was using most of the graphics processor at the time, so these are probably low. If HIGH is not smooth, use MEDIUM.

**Changing floors.** Measured on the same computer with production builds, MEDIUM, the same seed and the same camera, for the first entry of Factory 1 and every change between floors and buildings: the longest frame went from 111 to 1,522 ms (1,522 ms the first time a floor was opened, which compiled its shaders on the spot) down to 21 to 29 ms, and the time the page was blocked from up to 1,424 ms down to none. The camera now sets off within 50 ms and arrives after 0.64 s within a building and 1.2 s between buildings, where it used to take 1.7 to 4.6 s. With all floors kept, the page uses about 60 MB more memory (about 167 MB against 106 MB after 60 changes of floor), and it did not grow with more changes. Preparing the floors in the background after the page has loaded cost one frame of 56 ms in the first five seconds. Frame rates while looking at a floor are as before: 68 to 99 frames per second against 63 to 99.

**Memory and quality changes.** Measured the same way (production builds, MEDIUM, 1600 × 900): the shapes of the 3D view now take about 40 MB of memory where they took 130 MB. Points that several triangles share are stored once, directions and colours are stored in smaller numbers, and every worker uses one shared body shape. The page uses about 82 MB of memory after loading, against 163 MB before, and 85 to 144 MB while looking at a floor, against 181 to 256 MB. The longest frame in the first five seconds went from 49–63 ms down to 35–42 ms. A change of graphics quality now prepares its shaders over several frames before the picture changes. The first change to HIGH takes 0.35 to 0.46 s, where it froze the page for 2.1 to 2.3 s. A change to LOW takes 0.06 to 0.12 s, where it took 1.6 s. Frame rates while looking at a floor are the same or slightly higher: 72 to 87 frames per second against 62 to 84. The number of draw calls has not changed. In a 60-minute run that toured and changed floors, quality and speed, the shapes and shaders in use stayed constant. One texture used by the ambient-occlusion effect was left behind at every change of quality. That texture is now released.

**Materials and light.** Painted steel, brushed and galvanised metal, plastic, rubber, corrugated board, wood, cloth and skin are now told apart by how rough and metallic they are and by a fine grain of their own (brushing, orange peel, weave, fibre, zinc crystals), drawn by the graphics card without any texture and only where it is large enough to be seen. They are still drawn together, a few calls per floor fewer than before. At night the ceiling lamps leave pools of light on the floor and the machines, by day daylight falls in through the windows of the sunny wall, and close to a machine the fill light comes from over your shoulder; none of these is a light of its own, so no shader is compiled when the light changes. Measured on the same computer with production builds at MEDIUM, 1600 × 900, drawing a frame through to the end without waiting for the screen: from 10 % less to 6 % more time than before, depending on the view (about 12 to 16 ms a frame on the built-in graphics), the same memory (40 MB of shapes, 77 MB after loading), the same textures, and four more shaders.

**Machine control, camera and selection.** Measured the same way against the previous version (production builds, MEDIUM, 1600 Ã— 900, the same seed and views): the stop buttons add three draw calls on the floor being looked at, 1,400 to 2,800 triangles, three or four shapes and one shader; frame rates while looking at the overview, a floor, a department and a machine were the same within the spread of two runs (68 to 100 frames per second before, 74 to 100 now), and so was memory (27 to 29 MB of script memory). The first change to LOW stopped the picture for 174 to 202 ms; it now takes 35 to 104 ms. The cause was a shader prepared in advance for LOW being drawn too early by materials without lighting, while the picture was still at MEDIUM. The first change to HIGH still takes 0.42 to 0.47 s: most of that is the shaders of the effects themselves, which are compiled the first time they are drawn.

A finer worker figure, rounder at close range on the same seventeen bones (11,106 triangles instead of 5,836, with a shirt collar on both), is now used on HIGH for any worker within 9 metres of the camera; further away, and on MEDIUM and LOW, the shared figure is used as before. Every worker shares one fine shape, made the first time it is needed, one worker per frame. `?worker=fine` at the end of the address still uses it for every worker close enough for the detailed figure, at any quality. Measured close to a worker on HIGH (production builds, 1600 × 900, simulation paused): 44 to 51 frames per second against 50 to 51 with the previous version, the same within the spread of the runs, and the same number of draw calls. A rigged GLB can still be used for all workers instead (see `scene/people/asset.ts`).

**Changing to HIGH, and machine control (V4.6).** The effects of HIGH are now put together, their render targets set up and their shaders compiled and drawn once, a few at a time, while the picture is still drawn at the quality before; the walls and roofs of the buildings, which are made anew for HIGH, are prepared the same way. Measured three times each with production builds (1600 × 900, longest frame): the first change from MEDIUM to HIGH went from 459 to 507 ms down to 63 to 77 ms (one run of eleven took 417 ms), of which about 5 ms is script, the rest the graphics driver finishing its shaders; a later change to HIGH from 63 to 139 ms down to 49 to 98 ms; HIGH to MEDIUM from 35 to 49 ms to 35 to 42 ms; the first change to LOW from 70 to 104 ms to 35 to 83 ms. In an eight-minute run that went round the floors and changed quality every other minute, shapes, textures and shaders stayed the same once each quality had been used, and script memory stayed at 29 to 37 MB; the longest frames were at the changes of quality made while also moving to another floor (222 ms to HIGH, 250 ms to LOW, against 320 to 341 ms and 153 ms with the previous version). Frame rates afterwards are the same within the spread of the runs (MEDIUM: 64 to 94 frames per second before, 66 to 94 now; HIGH: 42 to 49 before, 41 to 52 now), HIGH uses one draw call fewer, two textures more and one shader fewer, and script memory is the same (27 to 32 MB). Close to a wall, the camera now stops at the columns and cabinets (0.8 m from the wall) rather than 1.1 m out; above 4.2 m it keeps clear of the cable trays and pipes (1.3 m).

**Changes that come at the same time (V4.7).** A change of floor, a change of quality and the camera now share the time between two pictures: nothing is prepared while a floor is being shown, a floor somebody waits for comes first, a change of quality gets about 4 ms a picture, half that when pictures are already slow, and no more than eight shaders wait for the graphics driver at once, so that one the picture needs at once never queues behind many. A newer request replaces one under way. The outline drawn round a building pointed at is prepared with the rest instead of when first shown, and cylinders are cut from one kept shape. Measured twice each against V4.6 (production builds, MEDIUM to start with, 1600 × 900, longest frame): a floor change while HIGH is prepared went from 278 to 306 ms down to 70 to 76 ms; LOW and a floor asked together from 84 to 104 ms to 56 ms; LOW then a floor of another building from 104 to 111 ms to 42 to 56 ms; LOW, HIGH and MEDIUM in quick succession from 49 to 111 ms to 35 ms; HIGH and a floor together from 97 to 146 ms to 83 to 97 ms; a change of quality during the tour from 70 to 118 ms to 35 to 70 ms; a plain floor change and quick changes of floor stayed at 21 to 28 ms. The price is time: a change of quality now takes 2.2 to 2.8 s instead of 0.8 to 1.3 s when it comes together with a floor change, while the picture goes on at the quality before and can be moved; *Preparing graphics…* shows meanwhile. Frame rates afterwards are the same within the spread of the runs (MEDIUM 65 to 91 frames per second against 66 to 86, HIGH 42 to 49 against 38 to 46), with the same draw calls, shapes, textures and shaders. In a 30-minute run with floors, all three qualities, 5x, the tour, sound, the whole factory paused and one machine kept paused throughout, shapes, textures and shaders stayed level for each quality, script memory stayed at 36 to 40 MB, the paused machine stayed paused, the clock always went on and nothing was written to the console. By day inside, the even light is a little lower and the light from the windows stronger, so the patches of sun and sky show: the picture is as bright on average as before, with more contrast near the windows.

### When there is no 3D view

The browser can refuse the 3D graphics (WebGL 2), or take them away while the factory is shown. One common way: the process that draws for all its tabs crashes. In Edge 159 on the computer this was tested on, WebGL is refused for every page after the third such crash, with graphics acceleration still on, until every Edge window is closed and opened again.

- **It cannot start.** A panel says so, with what to try and a **Retry** button. *Details* shows the reason the browser gave, which is also written to the console. Nothing is tried again by itself, and each press of Retry makes one canvas. After two crashes Edge blocks the page itself (*Web page caused context loss and was blocked*): Retry cannot help then, reloading the page does, and the panel says so.
- **It is taken away.** The view says *Restoring the 3D view…* for up to five seconds. If the browser brings it back, the scene starts afresh, by itself once in two minutes, and without the effects of HIGH until they are chosen again. Otherwise the same panel appears. The simulation goes on meanwhile.
- **It starts.** The first pictures are always drawn without the effects of HIGH, which follow once those have come out.

See [store/graphics.ts](../apps/web/src/store/graphics.ts) for the states and [scene/renderer.ts](../apps/web/src/scene/renderer.ts) for how the renderer is made.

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

871 automated tests cover the OEE maths, layout validation, routes and navigation, the simulation engine (including batches, vehicles, traffic between them, automatic doors and their faults, department balance, shortages, traceability, failures and scenarios), the REST API, the logic behind the 3D view (model sizes, press strokes and alignment, the sequence of every mechanism, feeds and belts that move as far as the goods on them, crane movements, animation following the server, where goods stand and travel, where they enter and leave machines, and camera positions, door states as shown and labels kept clear of panels, wall openings, door frames and leaves that keep their size, the opening each leaves, the loom kept in step and rollers turning with their webs, goods that never appear or vanish in the open, batches that change hands once, rejects that follow the count of the server, the phases of a cycle, and racks that show exactly the stock, a machine that pauses alone and holds its job, its mechanism and its material, and stays paused through maintenance that falls due, scenarios, quick presses of its button and the simulation started again, a camera that stops at walls and machines without jumping, and what a click picks where things overlap, the stop button's stroke, light and hold on the camera, a 3D view that is refused, taken away, brought back or asked for again without a second canvas, machines that run down when paused, every door at its first use), the visual simulation that runs in the browser (warehouses that stay inside their fill ranges, pallets that exist once, trucks that keep clear of each other and of what stands beside the road, vehicles that never jump, the same run for the same seed, pause, speed and reset, and its pages without a server), the people (walkways and crossings, waiting at the kerb, carts that give way, no contact with vehicles, machines or each other, no jumps, feet that stay put while they carry weight, strides that match the distance walked, feet on the floor and on ramps, turns that take their time, limbs that never spin round, boxes and cartons that stay in the hands, packing only what the packing machine beside the table makes, activities that blend, pause, resume and speed), the floors (built once and kept, a change of floor that replaces the one under way, the camera move and its length, what is drawn while it goes on, floor pictures that are painted and packed off the page and given back, compact vertex data that draws the same triangles, one worker shape shared by all, shaders prepared before a change of quality, a few at a time and only while no floor is waited for, a change of quality that replaces the one under way, effects and building walls made ready before HIGH is shown, the ambient-occlusion texture given back when the effect is removed, materials that keep metal, plastic, rubber, board, wood, cloth and skin apart and are still drawn together, light from lamps and windows, shadows by quality, the near plane of the camera, and floor props that stay where nobody walks or drives), doors that are fully open whenever a vehicle is in the doorway and close within a minute after, the tour, the sounds and the automatic graphics steps and the screens around it: navigation, the machine card, the door card, the KPIs, the toolbar, Material Flow and the simulation controls, run in a simulated browser (jsdom). The 3D picture itself is not tested automatically; check it with the tour above.

On Windows, run the tests from a folder path that starts with a capital drive letter (`C:`). With `c:`, Vitest can fail with "Cannot read properties of undefined".

## Connecting it to something real

Not included, and not to be attempted without the plant owner's permission. If it were wanted:

- **Equipment data.** Replace the engine with a service that reads OPC UA or MQTT and produces the same `LiveState`. The interface would not need to change.
- **Planning and maintenance systems.** Feed orders into demand, and maintenance tasks into the existing table.
- **Larger history.** Prisma supports PostgreSQL by changing the provider in the schema.
- **More than one user.** Sign-in, roles and encrypted connections would have to be added first.

Keep any such connection read-only. The actions in this app are simulation controls and were not designed to command equipment.
