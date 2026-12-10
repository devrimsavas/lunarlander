import { Sound } from "./audio/sound";
import { Camera } from "./render/camera";
import { drawHud, drawPrediction } from "./render/hud";
import { drawLander } from "./render/lander";
import { Particles } from "./render/particles";
import { Scene } from "./render/scene";
import { LM, MOON_RADIUS } from "./sim/constants";
import { Guidance, type GuidanceCommand } from "./sim/guidance";
import { DIFFICULTY, Mission, type Difficulty, type MissionEvent } from "./sim/mission";
import { MPH_PER_MS, outcomeMessages, score } from "./sim/outcome";
import { predict, type Prediction } from "./sim/predict";
import { localFrame, polar, scale, add } from "./sim/vec";
import type { Input } from "./ui/input";
import { saveSettings, type Settings } from "./ui/settings";
import * as U from "./ui/units";

type Mode = "title" | "playing" | "paused" | "result";

interface Message {
  text: string;
  color: string;
  until: number;
}

/** Throttle change per second while the key is held. */
const THROTTLE_RATE = 0.5;
/** How long a crash or landing plays before the result card opens, s. */
const RESULT_DELAY = 2.4;

export interface Ui {
  title: HTMLElement;
  pause: HTMLElement;
  result: HTMLElement;
  resultTitle: HTMLElement;
  resultLines: HTMLElement;
  resultStats: HTMLElement;
  best: HTMLElement;
}

/** The game: one mission at a time, the title/pause/result screens, and the frame loop. */
export class App {
  private readonly camera = new Camera();
  private readonly scene = new Scene();
  private readonly particles = new Particles();
  private mission: Mission;
  private guidance: Guidance;
  private mode: Mode = "title";
  /** The computer is flying (title background or "watch"). */
  private autopilot = true;
  private difficulty: Difficulty = "apollo";
  private messages: Message[] = [];
  private prediction: Prediction | null = null;
  private predictTimer = 0;
  private lastCommand: GuidanceCommand | null = null;
  private resultTimer = -1;
  /** The held throttle key just crossed the 60-100% gap; ignore it until released. */
  private gapJump = false;
  private clock = 0;
  private last = performance.now();
  private width = 0;
  private height = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly ctx: CanvasRenderingContext2D,
    private readonly input: Input,
    private readonly sound: Sound,
    private readonly ui: Ui,
    private settings: Settings,
  ) {
    this.mission = new Mission("cadet", this.randomSeed());
    this.guidance = new Guidance(this.mission);
    this.showBest();
    input.onPress = (action) => {
      this.sound.unlock();
      // Any flying control takes over from the computer.
      if (this.mode === "playing" && this.autopilot && action !== "pause" && action !== "warpUp" && action !== "warpDown") {
        this.autopilot = false;
        this.say("YOU HAVE CONTROL", "#55e0c6", 3);
      }
    };
  }

  get units(): U.Units {
    return this.settings.units;
  }

  updateSettings(settings: Settings): void {
    this.settings = settings;
  }

  // ------------------------------------------------------------ screens

  /** Start a mission. "demo" lets the computer fly the Apollo fuel load. */
  start(choice: Difficulty | "demo"): void {
    this.difficulty = choice === "demo" ? "apollo" : choice;
    this.autopilot = choice === "demo";
    this.mission = new Mission(this.difficulty, this.randomSeed());
    this.guidance = new Guidance(this.mission);
    this.particles.clear();
    this.messages = [];
    this.prediction = null;
    this.resultTimer = -1;
    this.camera.scale = this.camera.targetScale(this.mission.altitude);
    this.setMode("playing");
    if (this.autopilot) {
      this.say("THE COMPUTER IS FLYING - PRESS ANY CONTROL TO TAKE OVER", "#55e0c6", 6);
    } else {
      this.say("GO FOR POWERED DESCENT", "#7cc4ff", 5);
      this.say("BRAKE: THROTTLE UP (↑ / SHIFT) WITH THE THRUST POINTING BACK", "#e8eef7", 9);
      if (DIFFICULTY[this.difficulty].guidance) this.say("FOLLOW THE GREEN GUIDANCE MARKS", "#55e0c6", 9);
    }
  }

  restart(): void {
    this.start(this.autopilot && this.mode !== "result" ? "demo" : this.difficulty);
  }

  menu(): void {
    this.mission = new Mission("cadet", this.randomSeed());
    this.guidance = new Guidance(this.mission);
    this.autopilot = true;
    this.particles.clear();
    this.messages = [];
    this.resultTimer = -1;
    this.camera.scale = this.camera.targetScale(this.mission.altitude);
    this.mission.setWarp(10);
    this.showBest();
    this.setMode("title");
  }

  togglePause(): void {
    if (this.mode === "playing") this.setMode("paused");
    else if (this.mode === "paused") this.setMode("playing");
  }

  private setMode(mode: Mode): void {
    this.mode = mode;
    this.ui.title.classList.toggle("hidden", mode !== "title");
    this.ui.pause.classList.toggle("hidden", mode !== "paused");
    this.ui.result.classList.toggle("hidden", mode !== "result");
    if (mode !== "playing") {
      this.sound.engine(0);
      this.sound.thrusters(false);
    }
    this.input.releaseAll();
  }

  private showBest(): void {
    const b = this.settings.best;
    this.ui.best.textContent = b.apollo || b.cadet ? `BEST SCORES  APOLLO ${b.apollo}  ·  CADET ${b.cadet}` : "";
  }

  private randomSeed(): number {
    return 1 + Math.floor(Math.random() * 1_000_000);
  }

  private say(text: string, color: string, seconds: number): void {
    this.messages = this.messages.filter((m) => m.text !== text);
    this.messages.push({ text, color, until: this.clock + seconds });
    if (this.messages.length > 3) this.messages.shift();
  }

  // ------------------------------------------------------------- frame

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(1, rect.width);
    this.height = Math.max(1, rect.height);
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.camera.width = this.width;
    this.camera.height = this.height;
  }

  /** Start the frame loop. */
  run(): void {
    this.resize();
    this.menu();
    const loop = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
      this.last = now;
      this.frame(dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  private frame(dt: number): void {
    this.clock += dt;
    const m = this.mission;

    for (const action of this.input.takePressed()) this.handlePress(action);

    if (this.mode === "playing" || this.mode === "title") {
      if (m.flying) {
        if (this.autopilot) this.fly();
        else this.steer(dt);
      }
      m.update(dt);
      for (const event of m.drainEvents()) this.handleEvent(event);
      this.sound.engine(this.mode === "playing" && m.flying ? m.lander.throttle : 0);
      this.particles.update(dt);
      this.spawnDust();
    }

    // On the title screen, start a new demo when the last one is over.
    if (this.mode === "title" && !m.flying && this.resultTimer < 0) this.resultTimer = this.clock + 4;
    if (this.mode === "title" && this.resultTimer > 0 && this.clock > this.resultTimer) this.menu();
    if (this.mode === "playing" && this.resultTimer > 0 && this.clock > this.resultTimer) this.showResult();

    this.predictTimer -= dt;
    if (this.predictTimer <= 0 && m.flying) {
      this.predictTimer = 0.25;
      const horizon = Math.max(30, Math.min(700, (m.altitude / Math.max(1, -m.verticalSpeed)) * 2));
      this.prediction = predict(m.lander, m.terrain, horizon, horizon / 120);
    }

    this.draw(dt);
  }

  private handlePress(action: string): void {
    if (action === "pause") {
      this.togglePause();
      return;
    }
    if (this.mode !== "playing") return;
    const m = this.mission;
    if (action === "restart") this.restart();
    else if (action === "warpUp") m.changeWarp(1);
    else if (action === "warpDown") m.changeWarp(-1);
    else if (!this.autopilot && action === "fullThrottle") m.setThrottle(1);
    else if (!this.autopilot && action === "cutEngine") m.setThrottle(0);
    // The 60-100% gap: a fresh press at the 60% stop jumps to full thrust, and back.
    else if (!this.autopilot && action === "throttleUp" && m.lander.throttle >= LM.maxPartThrottle - 1e-9) {
      if (m.lander.throttle < 1) {
        m.setThrottle(1);
        this.gapJump = true;
      }
    } else if (!this.autopilot && action === "throttleDown" && m.lander.throttle >= 1) {
      m.setThrottle(LM.maxPartThrottle);
      this.gapJump = true;
    }
  }

  /** The player's controls held this frame. */
  private steer(dt: number): void {
    const m = this.mission;
    const left = this.input.isHeld("rotateLeft");
    const right = this.input.isHeld("rotateRight");
    m.rotate = (right ? 1 : 0) - (left ? 1 : 0);
    this.sound.thrusters(m.rotate !== 0);
    // Holding a key moves the throttle smoothly but stops at the 60% edge of the gap;
    // crossing it takes a new press (handlePress).
    const up = this.input.isHeld("throttleUp");
    const down = this.input.isHeld("throttleDown");
    if (!up && !down) this.gapJump = false;
    const t = m.lander.throttle;
    if (up && !this.gapJump && t < LM.maxPartThrottle) {
      const next = t === 0 ? LM.minThrottle : Math.min(LM.maxPartThrottle, t + THROTTLE_RATE * dt);
      if (t < LM.maxPartThrottle && next >= LM.maxPartThrottle) this.say("60% - PRESS AGAIN FOR FULL THRUST", "#ffb347", 3);
      m.setThrottle(next);
    }
    if (down && !this.gapJump && t < 1) {
      const next = t - THROTTLE_RATE * dt;
      m.setThrottle(next < LM.minThrottle ? 0 : next);
    }
    this.lastCommand = DIFFICULTY[m.difficulty].guidance ? this.guidance.command() : null;
  }

  /** The guidance computer flies (demo and title background). */
  private fly(): void {
    const m = this.mission;
    const c = this.guidance.command();
    m.rotate = 0;
    m.lander.pitch = c.pitch;
    m.setThrottle(c.throttle);
    this.lastCommand = c;
    // Watchable speed: fast in orbit, real time near the ground.
    const wanted = this.mode === "title" ? 25 : 10;
    if (m.timeWarp !== Math.min(wanted, m.maxWarp)) m.setWarp(Math.min(wanted, m.maxWarp));
    m.drainEvents().forEach((e) => {
      if (e.type !== "warpLimited") this.handleEvent(e);
    });
  }

  private handleEvent(event: MissionEvent): void {
    const quiet = this.mode === "title";
    switch (event.type) {
      case "fuelLow":
        if (!quiet) {
          this.sound.alarm();
          this.say("LOW FUEL", "#ffb347", 5);
        }
        break;
      case "fuelOut":
        if (!quiet) {
          this.sound.alarm();
          // LUNAR's wording.
          this.say(`FUEL OUT AT ${event.time.toFixed(2)} SECONDS`, "#ff6b5a", 8);
        }
        break;
      case "engineMinimum":
        if (!quiet) this.say("THE ENGINE CANNOT RUN BELOW 10%", "#ffb347", 3);
        break;
      case "warpLimited":
        if (!quiet && !this.autopilot) this.say(`TIME WARP ${event.warp}x NEAR THE SURFACE`, "#ffb347", 3);
        break;
      case "contact": {
        const crashed = event.outcome.kind === "crater" || event.outcome.kind === "damaged";
        const m = this.mission;
        if (event.outcome.kind !== "lost") {
          const { up } = localFrame(m.lander.position);
          if (crashed) {
            if (!quiet) this.sound.crash();
            this.particles.explosion(m.lander.position, up, event.outcome.kind === "crater" ? 60 : 25);
          } else if (!quiet) {
            this.sound.contact();
            this.say("CONTACT LIGHT", "#7cc4ff", 4);
          }
        }
        this.sound.engine(0);
        this.sound.thrusters(false);
        if (this.mode === "playing") this.resultTimer = this.clock + RESULT_DELAY;
        break;
      }
    }
  }

  private spawnDust(): void {
    const m = this.mission;
    if (!m.flying || m.lander.throttle <= 0) return;
    const alt = m.altitude;
    if (alt > 40) return;
    const s = m.surfaceDistance;
    const ground = polar(s / MOON_RADIUS, MOON_RADIUS + m.terrain.height(s));
    const { up, forward } = localFrame(ground);
    const strength = m.lander.throttle * (1 - alt / 40);
    this.particles.dust(add(ground, scale(up, 0.3)), up, forward, 0.4 + strength, Math.round(strength * 7));
  }

  // ------------------------------------------------------------ result

  private showResult(): void {
    const m = this.mission;
    const outcome = m.outcome;
    if (!outcome) return;
    this.resultTimer = -1;
    const r = outcome.report;
    const units = this.units;
    const titles = {
      perfect: outcome.atSite ? "The Eagle has landed" : "Perfect landing",
      good: outcome.atSite ? "The Eagle has landed" : "Down safely",
      damaged: "Craft damaged",
      crater: "Crashed",
      lost: "Lost in space",
    } as const;
    this.ui.resultTitle.textContent = titles[outcome.kind].toUpperCase();

    const lines: string[] = [];
    if (r) {
      // LUNAR's report line.
      lines.push(`ON MOON AT ${r.time.toFixed(2)} SECONDS - IMPACT VELOCITY ${(r.speed * MPH_PER_MS).toFixed(2)} MPH`);
    }
    lines.push(...outcomeMessages(outcome, U.distanceWords(r?.distanceFromSite ?? 0, units)));
    this.ui.resultLines.textContent = lines.join("\n");

    const points = score(outcome, m.startFuel);
    const best = this.settings.best[m.difficulty];
    const isRecord = !this.autopilot && points > best;
    if (isRecord) {
      this.settings.best[m.difficulty] = points;
      saveSettings(this.settings);
    }
    const stats: [string, string][] = r
      ? [
          ["IMPACT SPEED", U.speed(r.speed, units, 2)],
          ["FROM THE SITE", U.distance(r.distanceFromSite, units)],
          ["FUEL LEFT", U.fuel(r.fuel, units)],
          ["DESCENT TIME", U.clock(r.time)],
          ["SCORE", this.autopilot ? `${points} (COMPUTER)` : `${points}${isRecord ? "  NEW BEST" : ""}`],
          ["BEST", `${this.settings.best[m.difficulty]} (${m.difficulty.toUpperCase()})`],
        ]
      : [
          ["TIME", U.clock(m.lander.time)],
          ["FUEL LEFT", U.fuel(m.lander.fuel, units)],
          ["SCORE", "0"],
        ];
    this.ui.resultStats.replaceChildren(
      ...stats.map(([label, value]) => {
        const div = document.createElement("div");
        const dt = document.createElement("dt");
        const dd = document.createElement("dd");
        dt.textContent = label;
        dd.textContent = value;
        div.append(dt, dd);
        return div;
      }),
    );
    this.showBest();
    this.setMode("result");
  }

  // -------------------------------------------------------------- draw

  private draw(dt: number): void {
    const ctx = this.ctx;
    const m = this.mission;
    const cam = this.camera;
    const s = m.lander;
    cam.follow(s.position, m.altitude, 1 - Math.exp(-dt * 3));

    this.scene.drawSky(ctx, cam, cam.roll(s.position), this.clock);
    this.scene.drawSurface(ctx, cam, m.terrain, m.surfaceDistance);
    this.scene.drawSite(ctx, cam, m.terrain, this.clock);
    if (this.prediction && m.flying && this.mode !== "title") drawPrediction(ctx, cam, this.prediction);
    this.particles.draw(ctx, cam);
    const crashedHard = m.outcome?.kind === "crater";
    if (!crashedHard && m.outcome?.kind !== "lost") {
      drawLander(ctx, cam.toScreen(s.position), cam.scale, s.pitch, m.flying ? s.throttle : 0, this.clock, m.phase === "landed");
    }

    if (this.mode === "title") return;
    this.messages = this.messages.filter((msg) => msg.until > this.clock);
    drawHud(ctx, cam, {
      mission: m,
      units: this.units,
      guidance: this.autopilot || DIFFICULTY[m.difficulty].guidance ? this.lastCommand : null,
      prediction: this.prediction,
      messages: this.messages,
      demo: this.autopilot,
    });
  }
}
