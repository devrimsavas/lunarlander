# Notes on the original programs

Source: David H. Ahl, *BASIC Computer Games* (microcomputer edition, 1978), pages 106-109.
The listings are not reproduced here; these notes describe what was taken from them.

## LUNAR (page 106-107)

- Text game: every 10 seconds you enter a burn rate in pounds per second (0, or 8 to 200).
- Lunar module: total mass 33,000 lb with 16,500 lb of fuel. This remake uses the same numbers.
- Speed is printed in miles per hour and altitude as miles plus feet. The remake's mission computer
  log uses the same columns (SEC, MI + FT, MPH, LB FUEL, BURN RATE).
- Touchdown judgement, by impact speed in mph:
  - 1.2 or less: perfect landing
  - 10 or less: good landing
  - 60 or less: craft damaged, no way back
  - above 60: no survivors; the program reports the depth of the new crater as speed x 0.277 feet
- "FUEL OUT AT ... SECONDS" when the tanks are empty; the module then falls freely.
- LUNAR has no horizontal motion: the orbital speed is treated as a vertical speed. That is the
  main reason this remake takes its flight model from LEM instead.

## ROCKET (page 108)

- A variant by Eric Peters (DEC) of the same one-dimensional burn-rate game. Not used directly.

## LEM (page 108-109)

- By William Labaree II. Two-dimensional flight: you choose a burn time, a thrust percentage and a
  thrust attitude angle; gravity follows the inverse-square law, so orbits work.
- Thrust below 10% is not allowed (the real descent engine's limit). The remake keeps this.
- Ending far from the Moon gives a "lost in space" ending; the remake keeps it at 250 km altitude.
- The remake replaces LEM's step-by-step text input with continuous real-time control and a
  smaller integration step (0.02 s, velocity Verlet).

## What is new in the remake

- The descent engine runs at 10-60% or at full thrust, like the real one; the guidance brakes at
  full thrust and throttles down near the end of P63, as on Apollo.
- Real Apollo descent orbit (15 x 110 km perilune), real engine thrust (45,040 N) and Isp (311 s).
- Time warp limited by altitude.
- Guidance computer modelled loosely on Apollo's P63/P64/P66 programs.
- Tip-over check at touchdown (more than 12 degrees of tilt, or more than 2 m/s sideways).
- Landing site with a distance report ("MISSED THE LANDING SITE BY ...").
