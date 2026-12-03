const english = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const japanese = "アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワンあいうえおかきくけこさしすせそたちつてとなにぬねの";

const tickDuration = 38;
const ticksPerCharacter = 3;

export function randomScrambleCharacter(locale: "en" | "ja" = "en") {
  const alphabet = locale === "ja" ? japanese : english;
  return alphabet[Math.floor(Math.random() * alphabet.length)];
}

export function runScramble(render: (resolved: number) => boolean) {
  let tick = 0;
  const timer = window.setInterval(() => {
    tick += 1;
    if (!render(Math.floor(tick / ticksPerCharacter))) window.clearInterval(timer);
  }, tickDuration);
  return () => window.clearInterval(timer);
}
