# Zipper Factory Simulator

A browser-based 3D simulation of a zipper factory. Machines run their production cycles, workers follow their rounds, forklifts and carts move material between departments, and stacker cranes serve the automated warehouses. Everything is driven by a single deterministic simulation engine and runs entirely in the browser.

**Live demo:** https://ykk-factory-3d.onrender.com

![The three factory buildings by day](docs/images/overview.jpg)

> This is an independent demonstration of a fictional factory. Layouts, machines, people and figures are simulated. See [FACTORY_ASSUMPTIONS.md](FACTORY_ASSUMPTIONS.md) for what is modelled and why.

## Features

- Three buildings and five floors, viewable from the site overview down to individual machines.
- Animated machines for weaving, dyeing, molding, stamping, assembly, inspection and packing.
- Per-machine pause and resume. A paused machine holds its job and material while the rest of the factory keeps running.
- Fourteen fictional workers who inspect machines, carry goods, pack, take breaks and wait for traffic at crossings.
- Vehicles, doors, lifts, trucks and warehouse cranes that share one clock and never collide.
- A three-minute guided tour, optional factory sound generated in the browser, and day, night and inspection lighting.
- Step-by-step process views for coil, plastic and metal zippers, and a page with what was made today.
- English and Vietnamese.
- A link to every building, floor, department and machine, such as [a weaving machine](https://ykk-factory-3d.onrender.com/#WVG-03).
- Works on phones as well as on large screens.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/images/floor.jpg" alt="Factory 3 floor seen from above"><br>Factory 3, floor 1: fasteners, packing and warehouse</td>
    <td width="50%"><img src="docs/images/weaving.jpg" alt="Weaving machine with its status card"><br>A weaving machine up close</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/dyeing.jpg" alt="Dyeing machines, dryers and tanks"><br>Dyeing department</td>
    <td width="50%"><img src="docs/images/warehouse.jpg" alt="Racks of the automated warehouse"><br>Automated warehouse</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/night.jpg" alt="The factory site at night"><br>Night lighting</td>
    <td width="50%"><img src="docs/images/processes.jpg" alt="Process diagram from yarn to shipping"><br>Process route of a coil zipper</td>
  </tr>
</table>

## Getting started

Requires Node.js 22.12 or newer.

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
| Share what you are looking at           | Link button in the top bar                                             |
| Change the language                     | **Settings**                                                           |
| Control simulation speed                | Clock in the top bar: pause, 1x, 2x or 5x                              |

If rendering is slow, switch **Graphics quality** to MEDIUM or LOW, or enable **Adjust when slow**.

## Scripts

| Command                | Description                                            |
| ---------------------- | ------------------------------------------------------ |
| `npm run dev`          | Start the browser-only simulation on port 5173         |
| `npm run build`        | Type-check and build static files into `apps/web/dist` |
| `npm run preview`      | Serve the production build locally                     |
| `npm test`             | Run the test suite once                                |
| `npm run test:browser` | Check the 3D view of the production build in a browser |
| `npm run typecheck`    | Run strict TypeScript checks across all packages       |
| `npm run lint`         | Run ESLint                                             |
| `npm run format`       | Format the code with Prettier                          |

Every push is checked on GitHub, and goes online only if the format, lint, types, build, tests and a check of the 3D view in a browser all pass.

## Project structure

```
packages/shared   Factory layout, process definitions and the simulation engine
apps/web          React interface and 3D scene
```

## Tech stack

React 19, TypeScript, Vite, Three.js with React Three Fiber and Drei, Zustand and Tailwind CSS. Tests use Vitest.

No paid services or downloaded 3D assets are used; all models and textures are generated in code.

## Documentation

- [docs/GUIDE.md](docs/GUIDE.md): architecture, simulation details, deployment and performance measurements.
- [FACTORY_ASSUMPTIONS.md](FACTORY_ASSUMPTIONS.md): assumptions behind the simulated factory.

An earlier version with a server, a database and management pages is kept under the tag [`full-version`](https://github.com/DuongThanhPhat-09/YKK-Factory-clone/tree/full-version).
