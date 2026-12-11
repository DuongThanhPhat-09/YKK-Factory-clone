# Factory Assumptions

**Conceptual 3D Simulation - Not an Actual Plant Layout**

This is an independent demonstration and simulation. It is not an official YKK system. Nothing in it should be read as a statement about how any YKK site is built or run.

**In short:** which departments sit in which building (section 1) was supplied in the project brief. Everything else was invented.

## 1. Reference-based information

Supplied in the project brief. It has **not** been checked against any other source.

| Information | As supplied |
|---|---|
| Location | Nhon Trach, Dong Nai, Vietnam |
| Buildings | Three main factory buildings |
| Factory 1 | Slider manufacturing, automated warehouse |
| Factory 2, floor 1 | Dyeing, tape and chain storage |
| Factory 2, floor 2 | Weaving |
| Factory 3, floor 1 | Coil fasteners, metal fasteners, packing, shipping warehouse |
| Factory 3, floor 2 | Coil fasteners, Vislon fasteners |

## 2. Conceptual assumptions

Invented so that the factory could be drawn and simulated.

**Site and buildings**

- Building sizes, spacing, appearance and colours. Factory 1 is drawn as 56 x 38 m, Factory 2 as 48 x 38 m and Factory 3 as 60 x 40 m.
- The covered lanes, shutter doors and ramps between buildings, and how goods move between them.
- Every automatic door: where it is, its kind (sliding, rolling shutter or sectional), its size, and how long it takes to open, to close and to stay open. How it reacts to vehicles, and that a simulated fault stops it where it is, are invented as well. No real door, sensor or controller is represented, and the door card sends nothing to any equipment.
- Roads, parking, gates, trees, tanks, rooftop equipment, solar panels and loading docks.
- Everything inside the buildings apart from which departments are there: structure, windows, pipes, cable trays, electrical cabinets, safety equipment, signs, floor markings and furniture. None of it shows where real safety equipment or exits are.

**Departments**

- The area each department covers, and where it lies on its floor.
- Aisles, stairs, goods lifts, stands, restricted areas and vehicles.

**Process**

- The order of process steps, and which step feeds which.
- A product mix of 50% coil, 28% Vislon and 22% metal, and a base demand of 280 zippers per simulated minute.
- That all three products share the same woven and dyed tape, sliders, final assembly and packing line.

**Material flow**

- Fourteen material types, and the batch sizes in which they are made and moved.
- The bill of materials: how much of each input one unit of output needs.
- The size of every stock between two stages, and when storage is asked for more.
- The rule that a machine starts with half a batch or more, and takes the oldest stock first unless some is already beside it.
- Every transport route, carrier and speed. Goods go by cart on a floor, by shuttle and goods lift between floors and along covered lanes at ground level between buildings, by forklift to the shipping dock, and by truck from there.
- The fleet of 60 vehicles: their number, size, capacity, parking places and speed. Speeds were chosen so that movements can be followed on screen. How long loading takes, how much room a vehicle keeps around it, and the order in which loads are given out are invented.
- The standard container, and how much of each material it holds.
- A truck that leaves with four pallets and is back eight minutes later.

## 3. Fictional machine configurations

There are 50 machines. All of the following are fictional:

- Every machine's existence, count, name and position. Identifiers such as `WVG-01` were made up and match no real asset register.
- Every machine's appearance. The models show the general kind of equipment and copy no manufacturer's product.
- Footprints, production rates, power ratings, temperature and vibration limits.
- Failure rates, repair times, fault descriptions and alarm codes.

The values are in [plant.ts](packages/shared/src/plant.ts). They were adjusted until the demonstration behaved plausibly and were not measured anywhere.
