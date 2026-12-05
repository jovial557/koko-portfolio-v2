const assetPath = "/images/carrot/";
export const sprites = {
  idle: ["idle_01.png", "idle_02.png"],
  hopping: ["Hopping_01.png", "Hopping_02.png", "Hopping_03.png", "Hopping_04.png", "Hopping_5.png", "Hopping_6.png"],
  laptop: ["on_laptop_01.png", "on_laptop_02.png"],
} as const;

// "white" is the original art in the folder root; other colors are recolored sets in subfolders.
export const furColors = ["white", "brown", "bw", "grey", "lilac", "ginger", "cream", "chocolate"] as const;
export type FurColor = (typeof furColors)[number];

export function spritePath(frame: string, fur: FurColor = "white") {
  return assetPath + (fur === "white" ? "" : `${fur}/`) + frame;
}
