"use client";

import { useSyncExternalStore } from "react";
import { furColors, type FurColor } from "./sprites";

const storageKey = "carrot-appearance";
const changeEvent = "carrot-fur-change";
let memory: FurColor | null = null;

function read(): FurColor {
  try {
    const saved = window.localStorage.getItem(storageKey);
    return furColors.find((color) => color === saved) ?? "white";
  } catch {
    return "white";
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(changeEvent, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(changeEvent, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function setFurColor(color: FurColor) {
  try {
    window.localStorage.setItem(storageKey, color);
  } catch {
    // Storage can be unavailable (private mode); the choice then lasts only for this page view.
    memory = color;
  }
  window.dispatchEvent(new Event(changeEvent));
}

export function useFurColor(): FurColor {
  return useSyncExternalStore(subscribe, () => memory ?? read(), () => "white");
}
