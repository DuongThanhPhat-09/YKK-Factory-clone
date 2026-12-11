# YKK Nhon Trach Digital Twin

A conceptual zipper factory in 3D, with a live simulation of its machines, vehicles and materials.

### 🚀 [Live demo: ykk-factory.onrender.com](https://ykk-factory.onrender.com/)

_Hosted on a free plan: the first visit can take about a minute to wake the server._

> **Independent demonstration.** Not an official YKK system. All layouts, machines and data are simulated; see [FACTORY_ASSUMPTIONS.md](FACTORY_ASSUMPTIONS.md).

## Features

- **3D factory:** walk from the whole site down to a single machine
- **Live production:** output, OEE, alarms and maintenance
- **Material tracking:** trace every batch back to its raw material
- **Logistics:** automated warehouses and vehicles on the move
- **Simulation Lab:** nine what-if scenarios, such as a machine failure

## Tech stack

React · Three.js · TypeScript · Tailwind CSS · Fastify · WebSocket · Prisma · SQLite

## Run locally

Needs Node.js 20.19 or newer.

```bash
npm install
npm run setup
npm run dev
```

Open http://127.0.0.1:5173.

See the [full guide](docs/GUIDE.md) for the tour, architecture, API and deployment.
