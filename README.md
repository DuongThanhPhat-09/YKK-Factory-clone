# YKK Nhon Trach Factory Simulator

A browser-based 3D simulation of a zipper factory. Machines run their production cycles, workers follow their rounds, forklifts and carts move material between departments, and stacker cranes serve the automated warehouses. Everything is driven by a single deterministic simulation engine and runs entirely in the browser.

**Live demo:** https://ykk-factory.onrender.com (free hosting; the first request may take about a minute while the service wakes up)

> This is an independent demonstration and is not affiliated with YKK. Layouts, machines, people and figures are simulated. See [FACTORY_ASSUMPTIONS.md](FACTORY_ASSUMPTIONS.md) for what is modelled and why.

## Features

- Three buildings and five floors, viewable from the site overview down to individual machines.
- Animated machines for weaving, dyeing, molding, stamping, assembly, inspection and packing.
- Per-machine pause and resume. A paused machine holds its job and material while the rest of the factory keeps running.
- Fourteen fictional workers who inspect machines, carry goods, pack, take breaks and wait for traffic at crossings.
- Vehicles, doors, lifts, trucks and warehouse cranes that share one clock and never collide.
- A three-minute guided tour, optional factory sound generated in the browser, and day, night and inspection lighting.
- Step-by-step process views for coil, Vislon and metal zippers.

## Getting started

Requires Node.js 20.19 or newer.

```bash
npm install
npm run dev
```

Then open http://127.0.0.1:5173.

## Usage

The camera uses standard orbit controls: drag with the left mouse button to rotate, drag with the right button to pan, and scroll to zoom. Double-click a machine to move in close, and press Esc to close whatever is open.

| Task                                    | How                                                                    |
| --------------------------------------- | ---------------------------------------------------------------------- |
| Enter a building                        | Select it, then click **Enter**                                        |
| Change floor                            | Floor buttons in the location bar, or **Floor** in the toolbar         |
| Find a department or machine            | List button on the left of the location bar                            |
| Inspect a machine                       | Select it, then **Input**, **Process** or **Output** in its card       |
| Pause or resume a machine               | Red button on its control panel, or **Pause** / **Resume** in its card |
| Select a worker hidden behind a machine | Choose them under **Workers** in the department card                   |
| Show material movement                  | **Material flow** in the toolbar                                       |
| Change lighting                         | **Lighting**: Day, Night or Inspection                                 |
| Control simulation speed                | Clock in the top bar: pause, 1x, 2x or 5x                              |

If rendering is slow, switch **Graphics quality** to MEDIUM or LOW, or enable **Adjust when slow**.

## Scripts

| Command              | Description                                                              |
| -------------------- | ------------------------------------------------------------------------ |
| `npm run dev`        | Start the browser-only simulation on port 5173                           |
| `npm run build`      | Type-check and build static files into `apps/web/dist`                   |
| `npm run preview`    | Serve the production build locally                                       |
| `npm run dev:server` | Start the full version: API server on port 4000 and web app on port 5173 |
| `npm test`           | Run the test suite once                                                  |
| `npm run typecheck`  | Run strict TypeScript checks across all packages                         |
| `npm run lint`       | Run ESLint                                                               |

The full version adds production figures, alarms, maintenance planning, batch tracing and what-if scenarios. It needs a local SQLite database; run `npm run setup` once before `npm run dev:server`. See the [guide](docs/GUIDE.md#the-full-version-with-a-server) for details.

## Project structure

```
packages/shared   Factory layout, process definitions and the simulation engine
apps/web          React interface and 3D scene
apps/server       API server and database for the full version
```

Sau đó mở **http://127.0.0.1:5173**.

| Lệnh                 | Tác dụng                                                                 |
| -------------------- | ------------------------------------------------------------------------ |
| `npm run dev`        | Chạy bản mô phỏng 3D (chỉ cần trình duyệt)                               |
| `npm run build`      | Đóng gói thành web tĩnh trong `apps/web/dist`                            |
| `npm run dev:server` | Chạy bản đầy đủ có server: số liệu sản xuất, cảnh báo, bảo trì, truy vết |
| `npm test`           | Chạy bộ kiểm thử tự động                                                 |

---

## 🛠️ Công nghệ

React · Three.js · React Three Fiber · TypeScript · Zustand · Tailwind CSS · Vite · Vitest

---

## 📚 Tài liệu thêm

- [Hướng dẫn đầy đủ](docs/GUIDE.md) (tiếng Anh): kiến trúc, cách mô phỏng hoạt động, bản đầy đủ có server, API, triển khai và số liệu đo hiệu năng.
- [Giả định về nhà máy](FACTORY_ASSUMPTIONS.md): những gì là mô phỏng và vì sao.
