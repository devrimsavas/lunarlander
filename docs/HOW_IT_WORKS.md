# How it works

This document explains the idea behind the game and how the simulation, the guidance computer and the
rendering work. The code references point to files under `src/`.

## 1. The original idea

In 1969, a few months after Apollo 11, Jim Storer, a student at Lexington High School in Massachusetts,
wrote **LUNAR** in FOCAL on a DEC PDP-8. There was no screen to draw on, only a teletype. Every ten
seconds the program printed the time, your altitude, your speed and the fuel left, and asked how many
pounds of fuel per second to burn for the next ten seconds. You typed a number and waited for the next
line. If the speed at the surface was small enough you had landed; if not, the program told you how
deep a crater you had made.

That was the whole game, and it was enough: the player has to manage a fuel budget against gravity,
where burning too early wastes fuel and burning too late is fatal. Every lunar lander game since,
including Atari's 1979 arcade machine, keeps the same core.

David H. Ahl converted LUNAR to BASIC and printed it in *BASIC Computer Games* (pages 106-109)
together with two relatives:

| Program | Author | What it adds |
| --- | --- | --- |
| LUNAR | Jim Storer | The burn-rate game, with the Apollo LM's masses (33,000 lb, 16,500 lb of fuel) and the touchdown judgement |
| ROCKET | Eric Peters (DEC) | Another version of the same one-dimensional game |
| LEM | William Labaree II | Two dimensions: thrust angle, horizontal motion and inverse-square gravity, so orbits exist |

LUNAR is one-dimensional: it treats the orbital speed as if it were a falling speed. LEM is the one that
models the real problem, where most of the work is killing 1,700 m/s of *horizontal* speed.

**This remake** keeps LUNAR's numbers, its judgement and its messages, takes LEM's two-dimensional
orbital physics, and replaces the ten-second text turns with continuous real-time control. Everything
is at real scale, and a time warp makes the twelve-minute descent playable.

## 2. Architecture

```
src/sim      pure simulation: no DOM, no canvas, fully unit-tested
  constants.ts   Moon and LM numbers, physics step
  vec.ts         2D vectors and the local frame (up / forward)
  lander.ts      equations of motion, engine limits
  mission.ts     one flight: start state, fixed-step loop, events, log, touchdown
  guidance.ts    the autopilot / flight director (P63, P64, P66)
  predict.ts     look-ahead of the flight path
  terrain.ts     procedural surface and landing site
  outcome.ts     touchdown judgement, messages, score
src/render   camera, scene, lander art, particles, HUD (Canvas 2D)
src/audio    sounds synthesized with Web Audio (no audio files)
src/ui       keyboard/touch input, settings in localStorage, unit formatting
src/app.ts   game controller: screens, frame loop, events to sounds and messages
```

The simulation does not know it is being drawn. `Mission` is advanced with simulated seconds and reports
what happened through an event queue (`fuelLow`, `fuelOut`, `contact`, ...). The app turns events into
sounds and messages. Because of that split, the tests can fly complete missions in a few milliseconds.

## 3. The physics

### 3.1 Coordinates

The Moon's centre is the origin of a 2D plane containing the orbit. The landing site is on the positive
x-axis. The craft's position `p` and velocity `v` are plain world vectors in metres and m/s.

Everything the player sees is in the **local frame** at the craft (`vec.ts`, `localFrame`):

- `up` = p / |p|, away from the Moon's centre
- `forward` = `up` rotated by -90 degrees, the direction of flight

So the readouts are simple projections:

- altitude = |p| - R_moon - terrain height below
- vertical speed = v · up, horizontal speed = v · forward
- distance to the site = angle of p from the site × R_moon (along the curved surface)

### 3.2 Forces

Two accelerations act on the lander (`lander.ts`):

**Gravity**, inverse-square, from the Moon's gravitational parameter GM = 4.9049 × 10¹² m³/s²:

```
g(p) = -GM · p / |p|³
```

No "flat Moon, constant 1.62 m/s²" shortcut is taken. That is what makes orbits real: at 1,695 m/s
and 15 km altitude the lander falls around the Moon instead of into it. As it brakes, the "centrifugal"
part of the motion (v_h² / r) shrinks and the effective gravity grows from almost zero to the full
1.62 m/s².

**Thrust**, along the thrust direction set by the pitch angle θ (0 = straight up, -90° = straight back):

```
direction = up · cos θ + forward · sin θ
a_thrust  = throttle · F_max / m
```

### 3.3 Fuel and mass

The engine burns fuel in proportion to thrust (the rocket equation in its rate form):

```
mass flow = throttle · F_max / (Isp · g0) = throttle · 45,040 / (311 · 9.80665) ≈ throttle · 14.77 kg/s
```

The mass goes down as fuel burns, so the same throttle gives more acceleration later: about 3.0 m/s²
at ignition (15.0 t) and almost 6 m/s² near the end (about 7.6 t). The lander gets livelier as it goes,
as the real one did. Within a step the thrust uses the mean mass of the step, and when the tank empties
mid-step only the remaining part of the step gets thrust.

### 3.4 Integration

The state advances in fixed steps of DT = 0.02 s with **velocity Verlet**:

```
x(t+dt) = x + v·dt + ½·a(x)·dt²
v(t+dt) = v + ½·(a(x) + a(x(t+dt)))·dt
```

A naive Euler step adds energy every orbit, and the craft spirals outward. Verlet is symplectic and
keeps orbital energy (v²/2 - GM/r) steady over long coasts; a test checks this over a full revolution.

`Mission.advance` uses an accumulator: the real frame time × time warp is added to it, and whole
steps of 0.02 s are taken out. The physics is therefore identical at 60 fps, 144 fps or 50× warp, and
the result does not depend on the frame rate.

### 3.5 Time warp

A 12-minute descent in real time is long, so time can be sped up (1, 2, 5, 10, 25, 50×). The allowed
warp depends on altitude (`maxWarpAt`): 50× above 5 km, then lower, and 1× below 60 m. When the
ground comes closer the warp drops on its own. One frame is capped at 0.1 s × warp, so at 50× one
frame runs up to 250 physics steps.

### 3.6 The start state

The real descents began at the low point (perilune) of a 15 × 110 km orbit. The speed there follows
from the vis-viva equation:

```
a = (r_perilune + r_apolune) / 2
v = sqrt(GM · (2 / r - 1 / a)) ≈ 1,695 m/s at 15 km
```

The craft starts there, 540 km before the site, flying feet first with the engine pointing backwards,
ready for powered descent initiation (PDI).

## 4. The engine

The Apollo descent engine (DPS) is modelled with its two limits (`clampThrottle`, `stepThrottle`):

- **Not below 10%.** A request between 0 and 10% gives 10%. LUNAR had the same kind of rule: burn rates
  below 8 lb/s did nothing.
- **Nothing between 60% and 100%.** In that range the real engine's nozzle and injector wore out too
  fast. It ran either at full thrust or somewhere between 10% and 60%.

For the player, holding the throttle key moves smoothly up to 60% and stops there. A new key press jumps
across the gap to 100%, and a press of the down key jumps back. The HUD shows the gap as a striped area
on the throttle bar.

Attitude is changed by the reaction control thrusters at a fixed rate of 24°/s.

## 5. The guidance computer

`guidance.ts` is a simplified version of the Apollo landing guidance. Each frame it returns a throttle,
a pitch and the program name. It flies the demo and the title screen. In Cadet mode it shows its
recommended throttle and attitude as green marks on the HUD, the way the flight director needles
helped the crew.

The descent is split into three phases, named after the real programs:

### P63, braking

The goal is the **high gate**: 2.4 km before the site, 1.6 km up, moving at 45 m/s forward and
18 m/s down. The deceleration needed to bring horizontal speed from v down to v_gate over the distance
d left is:

```
a_needed = (v² - v_gate²) / (2·d)
```

That number grows as the craft approaches. **Ignition (PDI)** happens when it reaches 106% of what the
engine can give. So at first full thrust falls just short of the plan. But fuel burns, mass drops, the
available acceleration rises, and after about six minutes full thrust is more than the plan needs. The
command then falls into the 10-60% range and the throttle comes down to about 55-60%. Apollo 11 did the
same thing, with the throttle-down at about 6:24 after ignition. Vertical speed is steered toward the
rate that reaches the gate's altitude at the same time.

### P64, approach

From the high gate to the **low gate** (right above the site, 25 m up, falling at 1.2 m/s) the computer
uses an explicit polynomial guidance law. If the acceleration changes linearly with time, the
acceleration to command now, which brings a position error Δr and velocity v to the target velocity v_T
in t seconds, is:

```
a = 6·Δr / t² - 2·(2·v + v_T) / t
```

This is applied separately along the surface and vertically. The time-to-go t is not fixed: it is found
by bisection so that the commanded thrust uses about 60% of the engine. That leaves a margin, and it
keeps the throttle inside the usable range.

In this phase the LM is pitched back toward upright, and the craft comes down steeply, as on the real
approach, where the crew could see the landing site out of the window.

### P66, landing

The last tens of metres are flown like the real "rate of descent" mode: horizontal drift is damped,
and the descent rate is held at about altitude / 8 (between 3 m/s and 0.4 m/s). The craft settles onto
the surface at walking pace.

### From acceleration to commands

All three phases produce a wanted acceleration (a_x along the surface, a_z up). Gravity, reduced by
the centrifugal effect of the horizontal speed (g_eff = GM/r² - v_h²/r), is added to the vertical part.
The result gives the thrust direction (pitch = atan2(a_x, a_z)) and its size divided by the maximum
acceleration gives the throttle. If the demand exceeds the engine, the vertical part is kept and some
braking is given up: falling slowly is more important than stopping on time.

With the real fuel load the autopilot lands in about 11 min 40 s with roughly 110 kg of fuel left,
about 20 seconds of hovering. Apollo 11's powered descent took about 12½ minutes and also ended with
very little fuel.

## 6. Touchdown and judgement

When the altitude reaches zero, the craft is put exactly on the surface and the contact is judged
(`outcome.ts`) with **LUNAR's limits**, converted from the program's miles per hour:

| Impact speed | Result |
| --- | --- |
| ≤ 1.2 mph (0.54 m/s) | Perfect landing |
| ≤ 10 mph (4.5 m/s) | Good landing |
| ≤ 60 mph (27 m/s) | Craft damaged, stranded |
| > 60 mph | No survivors; crater depth = mph × 0.277 ft, as in LUNAR |

Two checks are added because the remake has a second dimension: the lander **tips over** (damaged) if
it is tilted more than 12° from the ground's normal at contact, including the local slope, or if it
moves sideways faster than 2 m/s. A landing within 200 m of the site counts as at the site; otherwise
the original message reports by how much it missed.

If the craft climbs above 250 km and is still rising, LEM's "lost in space" ending applies.

The score (0-1000) is made of touchdown softness (up to 500), accuracy (up to 300, zero at 2 km) and
fuel left (up to 200, full at 10% of the starting fuel).

## 7. The surface

The terrain (`terrain.ts`) is a function of distance along the surface, so it covers the whole path
from orbit without being stored. It is built from:

- six layers of 1D **value noise**, from 24 km waves 700 m high down to 22 m bumps under a metre;
- four sizes of **craters**, from 2.6 km basins to 4 m pits, each a parabolic bowl with a raised rim.
  Craters are placed by hashing the cell index, so they need no storage either;
- a **flat landing site** 120 m wide, blended into the surroundings over 500 m.

The same seed always gives the same surface; each new game picks a new seed.

## 8. The prediction line

The dotted line ahead of the craft (`predict.ts`) is a copy of the lander state flown forward with the
same `stepLander` and the current throttle and pitch, with a coarser 0.2 s step, until it hits the
ground or the look-ahead time runs out. It is recomputed four times a second. Since it uses the real
equations, it shows the true ballistic path, curved by the Moon's gravity and the engine.

## 9. Rendering

Canvas 2D, no engine and no images; everything is drawn with paths.

- **Camera** (`camera.ts`): the view rotates with the craft so that local "up" is always screen up,
  and the Moon turns under you as you fly around it. The zoom follows altitude, from a whole curved
  horizon in orbit to a few metres at touchdown, eased in log space so that big jumps feel even.
- **Surface**: only the visible stretch of terrain is sampled, at a step that matches the zoom. It is
  shaded by slope, with boulders drawn when zoomed in.
- **The plain**: the ground between the flight path and the viewer is drawn as seen at a low angle,
  with craters lit from the left (shadowed inner wall on the sun side, bright rim and ejecta) and dark
  maria. They sit on hashed grid cells in eight sizes, from 26 km down to under a metre, and only the
  sizes that show at the current zoom are drawn, so the ground stays detailed from orbit to touchdown.
  This is decoration only; the physics uses the terrain profile along the path.
- **Lander**: vector art of the LM. When far away it keeps a minimum size, so it never disappears.
  The flame is drawn additively and scales with the throttle.
- **Particles**: dust is blown sideways from the ground under the engine below 40 m, and there is an
  explosion on a crash.
- **HUD**: telemetry, throttle and fuel bars, an attitude dial with the guidance needle, and the
  **mission computer** panel, which prints a row every 10 seconds in LUNAR's own format
  (SEC, MI + FT, MPH, LB FUEL, BURN RATE), a nod to the teletype original.
- **Sound**: engine rumble from filtered noise following the throttle, thruster puffs, alarms, contact
  and crash, all generated with Web Audio.

## 10. Tests

`npm test` runs the Vitest suite. It covers:

- orbital energy kept over a full revolution;
- fuel flow and running out of fuel;
- the engine's 10% and 60-100% limits;
- terrain determinism and the flat site;
- warp limits and the 10-second log;
- free fall into a crater and the "lost in space" ending;
- full autopilot missions: with the real fuel load, landing at the site in 10-15 minutes with less
  than 10% fuel left, and in Cadet mode on several terrain seeds;
- the guidance never asks for a throttle the engine does not have, and it throttles down after
  braking at full thrust;
- LUNAR's judgement thresholds, crater depth, tip-over, messages and score.
