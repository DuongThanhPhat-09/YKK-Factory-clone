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
