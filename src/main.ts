import "./style.css";
import { App } from "./app";
import { Sound } from "./audio/sound";
import { Input, type Action } from "./ui/input";
import { loadSettings, saveSettings } from "./ui/settings";

function el<T extends HTMLElement = HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Missing #${id}`);
  return e as T;
}

const canvas = el<HTMLCanvasElement>("view");
const ctx = canvas.getContext("2d");
if (!ctx) throw new Error("2D canvas is not supported in this browser");

let settings = loadSettings();
const sound = new Sound();
sound.setMuted(!settings.sound);
const input = new Input();
input.attachKeyboard(window);

const app = new App(
  canvas,
  ctx,
  input,
  sound,
  {
    title: el("title"),
    pause: el("pause"),
    result: el("result"),
    resultTitle: el("result-title"),
    resultLines: el("result-lines"),
    resultStats: el("result-stats"),
    best: el("best"),
  },
  settings,
);

// ------------------------------------------------------------- top bar

const soundButton = el<HTMLButtonElement>("btn-sound");
const unitsButton = el<HTMLButtonElement>("btn-units");

function refreshBar(): void {
  soundButton.textContent = `SOUND: ${settings.sound ? "ON" : "OFF"}`;
  soundButton.classList.toggle("off", !settings.sound);
  unitsButton.textContent = `UNITS: ${settings.units === "imperial" ? "FT" : "M"}`;
}

function store(): void {
  saveSettings(settings);
  app.updateSettings(settings);
  refreshBar();
}

soundButton.addEventListener("click", () => {
  sound.unlock();
  settings = { ...settings, sound: !settings.sound };
  sound.setMuted(!settings.sound);
  store();
  soundButton.blur();
});
unitsButton.addEventListener("click", () => {
  settings = { ...settings, units: settings.units === "imperial" ? "metric" : "imperial" };
  store();
  unitsButton.blur();
});
refreshBar();

// --------------------------------------------------------- screen buttons

document.querySelectorAll<HTMLButtonElement>("[data-start]").forEach((button) => {
  button.addEventListener("click", () => {
    sound.unlock();
    app.start(button.dataset.start as "apollo" | "cadet" | "demo");
    button.blur();
  });
});
document.querySelectorAll<HTMLButtonElement>("[data-cmd]").forEach((button) => {
  button.addEventListener("click", () => {
    const cmd = button.dataset.cmd;
    if (cmd === "resume") app.togglePause();
    else if (cmd === "restart") app.restart();
    else if (cmd === "menu") app.menu();
    button.blur();
  });
});

// ------------------------------------------------------- touch controls

const touch = el("touch");
if (window.matchMedia("(pointer: coarse)").matches) touch.classList.remove("hidden");
touch.querySelectorAll<HTMLButtonElement>("[data-action]").forEach((button) => {
  const action = button.dataset.action as Action;
  const down = (e: Event) => {
    e.preventDefault();
    sound.unlock();
    input.press(action);
  };
  const up = (e: Event) => {
    e.preventDefault();
    input.release(action);
  };
  button.addEventListener("pointerdown", down);
  button.addEventListener("pointerup", up);
  button.addEventListener("pointercancel", up);
  button.addEventListener("pointerleave", up);
});

window.addEventListener("resize", () => app.resize());
app.run();
