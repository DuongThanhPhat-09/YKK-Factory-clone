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
- Every automatic door: where it is, its kind (sliding, rolling shutter or sectional), its size, and how long it takes to open, to close and to stay open. How it reacts to vehicles, its safety sensors, the four simulated faults (motor, power, jammed, sensor) and the safety interlock are invented as well. No real door, sensor or controller is represented, and the door card sends nothing to any equipment.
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
- The fleet of 62 vehicles: their number, size, capacity, parking places and speed. Speeds were chosen so that movements can be followed on screen. How long loading takes, how much room a vehicle keeps around it, and the order in which loads are given out are invented.
- The standard container, and how much of each material it holds.
- A truck that leaves with four pallets and is back eight minutes later (full version only).
- The receiving dock of Factory 1 with its door, and the two bays for trucks at each dock.

**The visual simulation**

The version that runs in the browser is made to be looked at. These are choices for a lively picture, not statements about any factory:

- How full the stores are: 50 to 70 % in Factory 1, 55 to 75 % in Factory 2 and 60 to 80 % in Factory 3. They are not inventory levels of YKK or anybody else.
- That every stage keeps step with the others at about 235 zippers a minute, and speeds up or slows down by itself when the stock it fills is low or high.
- The fourteen workers: their number, their work, their rounds, how long they take and how they look. They are made up, known by a number only, and stand for nobody. Their clothes are plain work clothes, not the uniform of any company. Nobody is tracked: they are drawn figures that follow a timetable.
- The walkways, crossings, flashing floor lights, tables, benches, shelves and fans, and the rule that people wait at the kerb until vehicles make way. They are not a safety concept.
- The pace. At 1x the simulation runs 3.75 times as fast as real time, so that vehicles and people move at a believable speed on screen. Jobs, trips and breaks are therefore much shorter than in any factory.
- The sounds, which are calculated and were recorded nowhere.
- That no machine breaks down, wears or is serviced, and that nobody places orders.
- Road trucks: the way they drive, four pallets each, 6 minutes to arrive, 6 to load or unload, 5 to leave, the tail lift, and the roller beds the pallets stand on. Unloading is done without a person or a pallet jack in sight.

## 3. Fictional machine configurations

There are 50 machines. All of the following are fictional:

- Every machine's existence, count, name and position. Identifiers such as `WVG-01` were made up and match no real asset register.
- Every machine's appearance. The models show the general kind of equipment and copy no manufacturer's product.
- How every machine works: its mechanisms, the order in which they move, their strokes and speeds. They show a believable way to do the job, not the way it is done anywhere.
- Footprints, production rates, power ratings, temperature and vibration limits.
- Failure rates, repair times, fault descriptions and alarm codes.

The values are in [plant.ts](packages/shared/src/plant.ts). They were adjusted until the demonstration behaved plausibly and were not measured anywhere.

## 4. Simulated metrics

Every number on screen is calculated by the simulation. None is measured.

| Metric | Where it comes from |
|---|---|
| Output, rate, rejects | The engine's material flow, with random variation |
| OEE | Standard formulas, applied to simulated counts and times |
| Temperature, vibration, power | Generated from machine status and load |
| Machine health | An invented wear model |
| Alarms, downtime | Random failures, or your own actions |
| Stock and shipments | Simulated storage and demand |
| Energy | Simulated power over time. Not a carbon or cost figure |
| Batch numbers | Counted up by the simulation. They match no real lot number |
| Work in progress, transfers, waiting | Counted from the simulated batches |
| Lead time | Age of the material in pallets that recently reached the shipping warehouse |
| Time to shortage | A stock, and what is on its way to it, divided by how fast it falls. Shown only while it clearly falls |
| Bottlenecks | Fixed rules: stopped machines, missing input, full output, late transport, long queues |
| Department balance | From the same simulated counts: output over the last hour, capacity as the slowest of the department's stages at their ideal rates without the machines that are stopped, what the next department could use at its own capacity (shared between departments that feed the same one), stock, how full its buffers are, how long its machines have waited for input, and the time to a shortage above. Flags use fixed thresholds |
| Traceability | Which simulated batch went into which. It is not a record of real goods |
| Scenario results | Two simulation runs with identical random events, compared |
| Insights | Fixed rules applied to the figures above |

Some values were chosen to make a better demonstration. Failures occur 1.4 times, and defects 1.7 times, as often as the machine settings alone would give. Production targets are 85% of ideal capacity.

The 24 hours of history created during setup are simulated as well.

## 5. Unverified process details

These simplify real manufacturing, and someone with process knowledge should assume they are wrong in detail.

- **Routes.** Real sequences vary by product, colour, size and finish. Each category here has one route.
- **Dyeing.** No dye recipe, chemical, temperature curve or dosing is represented. "Illustrative batch progress" is a visual aid only. Dyeing is modelled as a step with a speed.
- **Surface processing.** A generic finishing step: barrels of parts are lifted from tank to tank. The colours of the tanks mean nothing. No plating or coating chemistry is represented.
- **Element forming.** Coil, Vislon and metal elements are modelled by speed and material use alone.
- **Material use.** Figures such as 0.25 m of chain per zipper are placeholders.
- **Mixing.** Stock of the same kind is interchangeable. Real dye lots, shades and sizes must be kept apart.
- **Inspection.** Modelled as a chance of rejection that grows with machine wear and warnings. No real quality standard or defect type is represented. Seven stages inspect and set rejects aside as batches of their own; losses elsewhere count as scrap.
- **Storage.** Rack sizes, crane speeds, reorder points and delivery times are placeholders.
- **The warehouses of Factory 2 and Factory 3 run empty in a long run of the full version.** This does not happen in the visual simulation. It follows from the invented figures. It is not an accounting error, and not a fault of the 3D view, which draws one pallet for every place that is taken.
  - *Tape and chain (WH2)* is down to a few pallets after about two days. The plant can dye about 144 m of tape a minute, and the chain lines could use about 150 (2 m per metre of chain), so the first stock is used up and from then on each pallet goes to the line as soon as it is stored. Packing is hardly held up by it: most of the tape and chain is beside the machines and on the way to them.
  - *Finished goods (WH3)* are about half full on the first days and run down within a few weeks (22 of 120 places after 7 simulated days and 1 after 25, in the run that was looked at). Customers order 280 zippers a minute and the plant packs about 270 to 275 in the long run, so orders that have not been shipped add up. While any wait, a pallet leaves as soon as it is stored. Orders never lapse, so the store stays empty until output is above demand for long enough.
  - Machines that are never serviced wear down, which lowers output further. Servicing them is up to the user.
  - The limits for each item (`maxPallets`) add up to 54 of the 80 places in WH2 and 104 of the 120 in WH3, so neither can be completely full.

## 6. Limitations

**Do not use this for** capacity planning, investment, staffing, safety, environmental or maintenance decisions, or to describe the real site to anyone.

The simulation leaves out:

- Shifts, skills and how many people a factory needs. The workers of the visual simulation are there to be looked at: machines do not wait for them, and what they carry is not counted as stock.
- Product variety beyond three categories, and changeovers between them.
- Rework: rejected output is lost, and removed after 20 simulated minutes.
- Utilities such as water, steam, air and waste treatment.
- Cost, individual orders and delivery dates.
- Drivers' judgement. Vehicles follow timetables that reserve floor space in advance, so that they do not meet; real traffic rules, sensors and right of way are not modelled.
- Batteries, drivers and breakdowns of vehicles.
- Single pieces inside machines. A job is a batch; the sliders, cartons or lengths of chain seen in a machine show what it does with one, and their number is not a count. Rejects are counted by the simulation; one drawn reject stands for several (20 sliders, 10 m of tape, 1 m of chain, 5 bags), and which piece of the picture is rejected means nothing.
- Real mechanisms. The store and wet box beside the dyeing vessel, the way barrels of sliders are filled, plated and emptied, the folding of cartons, and the way faults on tape and chain are marked are invented so that goods can be followed; they do not describe any real machine.
- Forces. Speeds, strokes and turning follow set curves; there are no masses, friction or collisions.
- Reversing. Vehicles only drive forwards and turn on the spot. When a door goes out of service, a vehicle that could only stop where another is planned to pass goes through the door first rather than block that one for good.
- Lift timing. A ride takes the same 41 simulated seconds as before. Within it the platform travels 8 m in 12 seconds (about 0.67 m/s), and the time the gates and the turn leave is shared between driving on and off, so that no vehicle is drawn faster than it drives (at most 24 m/min, measured, for some 5.6 m on and 2.7 m off; a cart drives 26). Measured over 12 simulated hours, output is within 0.1 % of V3.3.
- Parked trucks and cars, which are scenery. The trucks that use the docks are the exception: the simulation moves them.

Three features may appear to do more, or less, than they do:

- **Moving a machine in the layout editor changes transport, but not the machine.** Vehicles plan new routes, which may take longer or be blocked. How fast the machine works stays the same.
- **Showing material flow changes only the picture.** The rates beside it come from the simulation.
- **Editing a product route changes only the diagram and the 3D overlay.** The simulation keeps its own process.

There is no connection to production systems, and no facility for controlling equipment.
