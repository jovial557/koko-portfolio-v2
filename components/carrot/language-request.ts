import type { Locale } from "@/i18n/routing";

const names = "(japanese|nihongo|jp|日本語|にほんご|english|eigo|en|英語|えいご)";
const toLocale = (name: string): Locale => (/^(japanese|nihongo|jp|日本語|にほんご)$/i.test(name) ? "ja" : "en");

// A visitor asking Carrot to change the portfolio's language, in English or
// Japanese. Questions about languages ("do you speak Japanese?") do not match.
const patterns: RegExp[] = [
  new RegExp(`\\b(?:switch|change|translate|set|swap|toggle|flip|convert|turn|go|put|make|show|read|view|use)\\b[^.?!]*?\\b(?:to|into|in|as)\\s+${names}\\b`, "i"),
  new RegExp(`^(?:please\\s+)?(?:in\\s+)?${names}(?:\\s+(?:please|pls))?[.!]*$`, "i"),
  new RegExp(`\\b${names}\\s+(?:please|pls)\\b`, "i"),
  new RegExp(`${names}\\s*(?:に|で)\\s*(?:して|してください|してね|変えて|かえて|切り替え|切替|表示|見せて|お願い|読みたい|見たい)`),
  new RegExp(`^${names}[。！!]*$`),
];

/**
 * The language the visitor asked for. "Change the language" with no language
 * named means the other one, so the caller passes the current locale.
 */
export function readLanguageRequest(question: string, current: Locale): Locale | null {
  const text = question.trim();
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    if (match) return toLocale(match[match.length - 1]);
  }
  if (/\b(?:switch|change|toggle|swap)\b[^.?!]*\blanguage\b|言語[^。！？]*(?:変|切り替|切替)/i.test(text)) {
    return current === "ja" ? "en" : "ja";
  }
  return null;
}
