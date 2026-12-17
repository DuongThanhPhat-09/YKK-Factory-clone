# 🏭 YKK Nhơn Trạch – Nhà máy dây kéo 3D

Một nhà máy sản xuất dây kéo thu nhỏ trong không gian 3D: máy móc vận hành, công nhân đi làm việc, xe nâng chở hàng, cần trục xếp kho và xe tải ra vào. Tất cả chạy ngay trên trình duyệt, không cần cài đặt gì thêm.

### 🚀 [Live demo: ykk-factory.onrender.com](https://ykk-factory.onrender.com/)

_Hosted on a free plan: the first visit can take about a minute to wake the server._

> **Independent demonstration.** Not an official YKK system. All layouts, machines and data are simulated; see [FACTORY_ASSUMPTIONS.md](FACTORY_ASSUMPTIONS.md).

## Features

- **Three buildings to walk through:** from the whole site down to the inside of a machine
- **Machines that work:** weaving, dyeing, molding, stamping, assembly, inspection and packing, each with its own mechanism
- **People:** fictional workers who walk, inspect, carry, pack and take breaks, and wait for traffic at crossings
- **Vehicles, doors, lifts and trucks:** one shared clock, no collisions
- **Guided tour and sound:** a three-minute flight through every department, and factory sounds made in the browser
- **Automated warehouses:** cranes store and fetch pallets around the clock
- **Processes step by step:** how coil, Vislon and metal zippers are made

A [full version](docs/GUIDE.md#the-full-version-with-a-server) with a server adds production figures, alarms, maintenance, tracing and what-if scenarios.

## Tech stack

React · Three.js · React Three Fiber · TypeScript · Zustand · Tailwind CSS

## Run locally

Needs Node.js 20.19 or newer.

```bash
npm install
npm run dev
```

Open http://127.0.0.1:5173.

See the [full guide](docs/GUIDE.md) for the tour, architecture, API and deployment.
