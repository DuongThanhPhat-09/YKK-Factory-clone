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
