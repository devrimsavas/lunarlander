# Lunar Lander - Apollo descent

A modern remake of **LUNAR** (Jim Storer, 1969) and **LEM** (William Labaree II) from David H. Ahl's
*BASIC Computer Games* (pages 106-109). You fly the last twelve minutes of an Apollo Moon landing at real
scale: a real lunar module, a real orbit and real fuel, with time warp for the long braking phase.

## The original idea

In 1969 Jim Storer, a student at Lexington High School, wrote LUNAR on a PDP-8 teletype: every ten
seconds the computer printed your altitude, speed and fuel, and you typed how many pounds of fuel per
second to burn. Land softly before the fuel runs out, or make a crater. David Ahl converted it to BASIC
and published it with two variants, ROCKET by Eric Peters and LEM by William Labaree II, which added a
thrust angle and real orbital mechanics.

This remake keeps LUNAR's numbers, judgement and messages, takes LEM's two-dimensional physics, and
turns the ten-second text turns into real-time flight at real scale. The full technical write-up, from
the physics to the guidance computer, is in [docs/HOW_IT_WORKS.md](docs/HOW_IT_WORKS.md).

## Features

- Real Moon and a 15 x 110 km descent orbit; 2D orbital mechanics (velocity Verlet).
- Apollo LM numbers: 15 t at ignition, about 7.5 t of fuel, 45 kN descent engine that runs at
  10-60% or at full thrust (the real engine could not be used between 60% and 100%).
- Three ways to play: **Apollo** (real fuel), **Cadet** (40% more fuel and guidance marks),
  **Watch** (the guidance computer flies; press any control to take over).
- Simplified Apollo guidance: P63 braking, P64 approach, P66 landing.
- LUNAR's original touchdown judgement and messages, and a mission computer log in LUNAR's format.
- Predicted flight path, procedural terrain, Web Audio sound, imperial or metric units, best scores.
- Keyboard and touch controls.

## Controls

| Key | Action |
| --- | --- |
| Left / Right, A / D | Rotate the lunar module |
| Up / Down, W / S | Throttle up / down (press again at 60% for full thrust) |
| Shift or Z | Full throttle |
| X | Cut the engine |
| + / - (or . / ,) | Time warp |
| P or Esc | Pause |
| R | Restart |

## Development

```bash
npm install
npm run dev        # start the dev server
npm test           # unit tests (Vitest)
npm run build      # typecheck and build into dist/
```

TypeScript, Vite and Canvas 2D; no game engine and no runtime dependencies.

```
src/sim      physics, mission, guidance computer, outcome (no DOM)
src/render   camera, scene, lander, particles, HUD
src/audio    synthesized sound
src/ui       input, settings, unit formatting
```

## Credits

LUNAR by Jim Storer, ROCKET by Eric Peters, LEM by William Labaree II, published by David H. Ahl in
*BASIC Computer Games* (Creative Computing). See [original/NOTES.md](original/NOTES.md) and the in-game
About page. Remake by Devrim Savas.
