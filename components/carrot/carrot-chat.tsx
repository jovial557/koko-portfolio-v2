"use client";

import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter } from "next/navigation";
import Image from "next/image";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { chatLimits, type ConversationMessage } from "@/lib/carrot/chat-contract";
import type { Locale } from "@/i18n/routing";
import { localeRequestEvent, switchLocale } from "../language-switcher";
import { approvedProjectLinks, isApprovedProjectPath, projectMessageKey, type ProjectId } from "@/lib/carrot/project-links";
import { prepareProjectGuide, type ToolEntry } from "@/lib/carrot/tool-contract";
import {
  isInvalidProjectSelection, projectMenu, projectMenuContext,
  projectMenuSuggestion, readProjectSelection,
} from "./project-menu";
import { carryCarrotSession, peekCarrotSession } from "./carrot-session";
import { readLanguageRequest } from "./language-request";
import { ToolLog } from "./tool-log";
import { replyErrorMessage, streamReply } from "./stream-reply";
import { useCarrotVoice } from "./use-carrot-voice";
import { displayWords, type TextRange } from "./voice-timing";
import { sprites, spritePath } from "./sprites";
import { useFurColor } from "./use-fur-color";
import styles from "./carrot.module.css";
import { newGame, outcome, playMove, winningLine, type GameState } from "./tic-tac-toe";
import { Arcade, ArcadeMenu, gameIds, type ArcadeGame } from "./arcade";

const projectPaths = new RegExp(
  `(?<!\\S)(${Object.keys(approvedProjectLinks).join("|")})(?=[\\s.,!?]|$)`,
  "g",
);
const motionEase = [0.22, 1, 0.36, 1] as const;
type ChatMessage = ConversationMessage & { id: number; tools?: ToolEntry[]; projectMenu?: true; game?: GameState; arcade?: true; arcadeGame?: ArcadeGame };
const thinkingPhrases = ["council", "harvesting", "nibbling", "overclocking"] as const;
const resizeEdges = ["n", "s", "e", "w", "ne", "nw", "se", "sw"] as const;
type WindowBox = { x: number; y: number; width: number; height: number };
type WindowGesture = {
  id: number;
  startX: number;
  startY: number;
  box: WindowBox;
  edge: (typeof resizeEdges)[number] | "move";
};
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function Thinking({ reduced }: { reduced: boolean }) {
  const t = useTranslations("carrot");
  const [frame, setFrame] = useState(0);
  const [phrase, setPhrase] = useState(0);
  const fur = useFurColor();

  useEffect(() => {
    if (reduced) return;
    const animation = window.setInterval(() => setFrame((index) => (index + 1) % sprites.laptop.length), 260);
    const rotation = window.setInterval(() => setPhrase((index) => (index + 1) % thinkingPhrases.length), 3000);
    return () => {
      window.clearInterval(animation);
      window.clearInterval(rotation);
    };
  }, [reduced]);

  return (
    <div className={styles.thinking} role="status" aria-label={t("thinking")}>
      <Image src={spritePath(sprites.laptop[frame], fur)} width={24} height={24} alt="" unoptimized />
      <span aria-hidden="true" data-locale-text>✳ {t(`thinkingPhrases.${thinkingPhrases[phrase]}`)}</span>
    </div>
  );
}

type PendingReply = { id: number; controller: AbortController };

function recentContext(completed: ConversationMessage[], question: string): ConversationMessage[] {
  const recent: ConversationMessage[] = [{ role: "user", content: question }];
  let remaining = chatLimits.contextCharacters - question.length;
  for (let index = completed.length - 2; index >= 0 && recent.length + 2 <= chatLimits.messages; index -= 2) {
    const pair = completed.slice(index, index + 2);
    const length = pair[0].content.length + pair[1].content.length;
    if (length > remaining) break;
    remaining -= length;
    recent.unshift(...pair);
  }
  return recent;
}

function Reply({ text, highlight, localized }: { text: string; highlight: TextRange | null; localized?: true }) {
  const projects = useTranslations("home.projects");

  function renderWords(value: string, offset: number) {
    let cursor = 0;
    return displayWords(value).flatMap(({ segment, index }) => {
      const start = offset + index;
      const end = start + segment.length;
      const isSpoken = highlight !== null && start <= highlight.start && end > highlight.start;
      const prefix = value.slice(cursor, index);
      cursor = index + segment.length;
      return [prefix, (
        <span key={start} className={styles.spokenWord} data-spoken={isSpoken || undefined}>{segment}</span>
      )];
    }).concat(value.slice(cursor));
  }

  const parts = [];
  let cursor = 0;
  for (const part of text.split(projectPaths)) {
    const start = cursor;
    cursor += part.length;
    if (isApprovedProjectPath(part)) {
      const { href } = approvedProjectLinks[part];
      const project = part === "/muji" ? "muji" : "nypl";
      parts.push(<a key={`project-${start}`} href={href}>{projects(`${project}.linkLabel`)}</a>);
    } else {
      parts.push(...renderWords(part, start));
    }
  }
  return localized ? <span data-locale-text>{parts}</span> : parts;
}

export function CarrotChat({ open, anchor, reduced, onHide, onGuide, onResetGuide }: {
  open: boolean;
  anchor: RefObject<HTMLButtonElement | null>;
  reduced: boolean;
  onHide: (restoreFocus?: boolean) => void;
  onGuide: (project: ProjectId) => boolean;
  onResetGuide: () => void;
}) {
  const t = useTranslations("carrot");
  const projects = useTranslations("home.projects");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const pathname = usePathname();
  const suggestions = [t("questions.recent"), t("questions.approach"), t("questions.guide"), t("game.suggestion")];
  const viewport = useRef<HTMLDivElement>(null);
  const terminal = useRef<HTMLElement>(null);
  const appliedBox = useRef<WindowBox | null>(null);
  const windowBox = useRef<WindowBox | null>(null);
  const bounds = useRef({ left: 0, top: 0, right: 0, bottom: 0 });
  const gesture = useRef<WindowGesture | null>(null);
  const positionWindow = useRef<(() => void) | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const promptInput = useRef<HTMLInputElement>(null);
  const [expanded, setExpanded] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const [carried] = useState(peekCarrotSession);
  const nextId = useRef(Math.max(-1, ...(carried?.messages.map(({ id }) => id) ?? [])) + 1);
  const pending = useRef<PendingReply | null>(null);
  const guideTimer = useRef<number | undefined>(undefined);
  const [activeMenu, setActiveMenu] = useState<number | null>(null);
  const completed = useRef<ConversationMessage[]>(carried?.completed ?? []);
  const [messages, setMessages] = useState<ChatMessage[]>(() => (carried?.messages as ChatMessage[] | undefined) ?? []);
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState<"idle" | "waiting" | "streaming" | "guiding">("idle");
  const [streamingId, setStreamingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latestGame = messages.findLast(message => message.game);
  const latestArcade = messages.findLast(message => message.arcade);
  const arcadeActive = latestArcade?.id === messages.at(-1)?.id;
  const thinking = status === "waiting";
  const voice = useCarrotVoice();

  useLayoutEffect(() => {
    const layer = viewport.current;
    const bunny = anchor.current;
    if (!open || !layer || !bunny) return;

    const visible = window.visualViewport;
    function position() {
      if (!layer || !bunny) return;
      const safe = layer.getBoundingClientRect();
      const visualLeft = visible?.offsetLeft ?? 0;
      const visualTop = visible?.offsetTop ?? 0;
      const left = Math.max(safe.left, visualLeft) + 12;
      const right = Math.min(safe.right, visualLeft + (visible?.width ?? document.documentElement.clientWidth)) - 12;
      const top = Math.max(safe.top, visualTop) + 12;
      const bottom = Math.min(safe.bottom, visualTop + (visible?.height ?? window.innerHeight)) - 12;
      const mobile = document.documentElement.clientWidth < 600;
      bounds.current = { left, top, right: Math.max(left + 1, right), bottom: Math.max(top + 1, bottom) };
      const custom = windowBox.current;
      const defaultWidth = Math.max(1, mobile ? right - left : Math.min(expanded ? 680 : 520, right - left));
      const defaultHeight = Math.max(1, Math.min(
        expanded ? 520 : 340,
        (visible?.height ?? window.innerHeight) * (mobile ? 0.45 : 0.55),
        bottom - top,
      ));
      const width = clamp(custom?.width ?? defaultWidth, 1, bounds.current.right - left);
      const height = clamp(custom?.height ?? defaultHeight, 1, bounds.current.bottom - top);
      const bunnyRect = bunny.getBoundingClientRect();
      const center = (bunnyRect.left + bunnyRect.right) / 2;
      const x = clamp(custom?.x ?? center - width / 2, left, bounds.current.right - width);
      const y = clamp(custom?.y ?? Math.min(bunnyRect.top - 8, bottom) - height, top, bounds.current.bottom - height);

      appliedBox.current = { x, y, width, height };
      layer.style.setProperty("--terminal-x", `${x - safe.left}px`);
      layer.style.setProperty("--terminal-y", `${y - safe.top}px`);
      layer.style.setProperty("--terminal-width", `${width}px`);
      layer.style.setProperty("--terminal-height", `${height}px`);
      layer.style.setProperty("--terminal-origin", `${Math.max(12, Math.min(center - x, width - 12))}px 100%`);
    }

    positionWindow.current = position;
    position();
    const frame = requestAnimationFrame(position);
    const observer = new ResizeObserver(position);
    observer.observe(bunny);
    window.addEventListener("resize", position);
    visible?.addEventListener("resize", position);
    visible?.addEventListener("scroll", position);
    return () => {
      positionWindow.current = null;
      gesture.current = null;
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", position);
      visible?.removeEventListener("resize", position);
      visible?.removeEventListener("scroll", position);
    };
  }, [anchor, expanded, open]);

  // A chat carried across a language switch goes straight back to the prompt.
  // This also runs when Next reveals a kept route: take the newest conversation.
  const resuming = useRef(carried !== null);
  const applied = useRef(carried?.version ?? 0);
  useEffect(() => {
    const next = peekCarrotSession();
    if (!next || next.version <= applied.current) return;
    applied.current = next.version;
    resuming.current = true;
    completed.current = [...next.completed];
    nextId.current = Math.max(nextId.current, ...next.messages.map(({ id }) => id + 1));
    setMessages(next.messages as ChatMessage[]);
  }, []);
  useEffect(() => {
    if (!open) return;
    if (resuming.current) {
      resuming.current = false;
      promptInput.current?.focus({ preventScroll: true });
    } else closeButton.current?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    const container = scroll.current;
    if (!open || !container) return;
    container.scrollTo({ top: container.scrollHeight, behavior: reduced || !messages.length ? "instant" : "smooth" });
  }, [messages, error, open, reduced, thinking]);

  useEffect(() => () => {
    pending.current?.controller.abort();
    window.clearTimeout(guideTimer.current);
  }, []);

  function cancelPending() {
    voice.stop();
    window.clearTimeout(guideTimer.current);
    guideTimer.current = undefined;
    const request = pending.current;
    if (request) {
      pending.current = null;
      request.controller.abort();
      setMessages((current) => current.filter((message) => message.id !== request.id));
    }
    setStreamingId(null);
    setStatus("idle");
  }

  function close(restoreFocus = true) {
    cancelPending();
    onHide(restoreFocus);
  }

  const dismiss = useEffectEvent((restoreFocus: boolean) => close(restoreFocus));
  useEffect(() => {
    if (!open) return;
    const bunny = anchor.current;
    const toggle = () => dismiss(true);
    bunny?.addEventListener("click", toggle);
    function outside(event: globalThis.PointerEvent) {
      const path = event.composedPath();
      if (terminal.current && path.includes(terminal.current)) return;
      if (anchor.current && path.includes(anchor.current)) return;
      dismiss(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented) {
        event.preventDefault();
        dismiss(true);
      }
    }
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape);
    return () => {
      bunny?.removeEventListener("click", toggle);
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", escape);
    };
  }, [anchor, open]);

  function startGesture(event: PointerEvent<HTMLElement>, edge: WindowGesture["edge"]) {
    if (event.button !== 0 || (gesture.current && gesture.current.id !== event.pointerId)) return;
    if (edge === "move" && event.target instanceof Element && event.target.closest("button")) return;
    const box = appliedBox.current;
    const panel = terminal.current;
    if (!box || !panel) return;
    event.preventDefault();
    panel.setPointerCapture(event.pointerId);
    gesture.current = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      box,
      edge,
    };
  }

  function moveGesture(event: PointerEvent<HTMLElement>) {
    const active = gesture.current;
    if (!active || event.pointerId !== active.id) return;
    const { box, edge, startX, startY } = active;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    const limit = bounds.current;
    const width = Math.min(box.width, limit.right - limit.left);
    const height = Math.min(box.height, limit.bottom - limit.top);
    const x = clamp(box.x, limit.left, limit.right - width);
    const y = clamp(box.y, limit.top, limit.bottom - height);

    if (edge === "move") {
      windowBox.current = { x: x + dx, y: y + dy, width, height };
    } else {
      const minWidth = Math.min(320, width);
      const minHeight = Math.min(220, height);
      const left = edge.includes("w") ? clamp(x + dx, limit.left, x + width - minWidth) : x;
      const top = edge.includes("n") ? clamp(y + dy, limit.top, y + height - minHeight) : y;
      const right = edge.includes("e") ? clamp(x + width + dx, x + minWidth, limit.right) : x + width;
      const bottom = edge.includes("s") ? clamp(y + height + dy, y + minHeight, limit.bottom) : y + height;
      windowBox.current = { x: left, y: top, width: right - left, height: bottom - top };
    }
    positionWindow.current?.();
  }

  function endGesture(event: PointerEvent<HTMLElement>) {
    if (event.pointerId === gesture.current?.id) gesture.current = null;
  }

  function reset() {
    cancelPending();
    onResetGuide();
    setActiveMenu(null);
    voice.clear();
    completed.current = [];
    setMessages([]);
    setDraft("");
    setError(null);
  }

  function remember(question: string, answer: string) {
    completed.current = [
      ...completed.current,
      { role: "user" as const, content: question },
      { role: "assistant" as const, content: answer },
    ].slice(-(chatLimits.messages - 1));
  }

  function addLocalReply(user: ChatMessage, reply: ChatMessage, context = reply.content) {
    setMessages((current) => [...current, user, reply].slice(-24));
    remember(user.content, context);
  }

  function startGuide(project: ProjectId) {
    if (onGuide(project)) voice.stop();
    else setError(t("projects.missing"));
  }

  function updateGame(id: number, action: (game: GameState) => GameState) {
    setMessages(current => current.map(message =>
      message.id === id && message.game ? { ...message, game: action(message.game) } : message
    ));
  }

  function selectArcade(id: number, game: ArcadeGame | undefined) {
    setMessages(current => current.map(message => message.id === id
      ? { ...message, arcadeGame: game, game: game === "tic" ? newGame() : undefined }
      : message));
  }

  async function send(value: string) {
    const question = value.trim().slice(0, chatLimits.userCharacters);
    if (!question || pending.current || guideTimer.current !== undefined) return;

    const user: ChatMessage = { id: nextId.current++, role: "user", content: question };
    setDraft("");
    setError(null);
    voice.stop();

    const gameRequest = /^(?:let['’]?s play(?: a game)?|play a game|ゲーム(?:を)?しよう|ゲーム(?:で)?遊ぼう)[.!?。！？\s👾]*$/iu;
    const directTic = /^(?:let['’]?s play tic[- ]?tac[- ]?toe|play tic[- ]?tac[- ]?toe|tic[- ]?tac[- ]?toe|三目並べ(?:しよう|をしよう|で遊ぼう)?|マルバツゲーム(?:しよう)?)[.!?。！？]*$/i;
    if (question === t("game.suggestion") || gameRequest.test(question) || directTic.test(question)) {
      setActiveMenu(null);
      const tic = directTic.test(question);
      const reply: ChatMessage = { id: nextId.current++, role: "assistant", content: t("game.menu"), arcade: true, arcadeGame: tic ? "tic" : undefined, game: tic ? newGame() : undefined };
      setMessages(current => [...current.map(message => message.game ? { ...message, game: { ...message.game, closed: true } } : message), user, reply].slice(-24));
      return;
    }
    if (arcadeActive && latestArcade && !latestArcade.arcadeGame && /^[1-6]$/.test(question.normalize("NFKC"))) {
      selectArcade(latestArcade.id, gameIds[Number(question.normalize("NFKC"))-1]);
      return;
    }
    if (latestGame?.game && !latestGame.game.closed && !outcome(latestGame.game.board) && (!latestGame.arcade || arcadeActive)) {
      if (/^[1-9]$/.test(question.normalize("NFKC"))) {
        updateGame(latestGame.id, game => playMove(game, Number(question.normalize("NFKC")) - 1));
        return;
      }
      if (/^(?:quit|exit|back to chat|やめる|終了|チャットに戻る)[.!?。！？]*$/i.test(question)) {
        updateGame(latestGame.id, game => ({ ...game, closed: true }));
        return;
      }
    }

    const guideQuestion = (value: string) => value.toLowerCase().replace(/[.!?。！？]+$/, "");
    if ([projectMenuSuggestion, t("questions.guide")].some((value) => guideQuestion(value) === guideQuestion(question))) {
      const id = nextId.current++;
      setActiveMenu(id);
      addLocalReply(user, { id, role: "assistant", content: t("projects.intro"), projectMenu: true }, projectMenuContext);
      promptInput.current?.focus({ preventScroll: true });
      return;
    }

    const language = readLanguageRequest(question, locale);
    if (language) {
      const already = language === locale;
      const reply: ChatMessage = {
        id: nextId.current++, role: "assistant",
        content: t(already ? (language === "ja" ? "language.alreadyJa" : "language.alreadyEn") : (language === "ja" ? "language.toJa" : "language.toEn")),
      };
      addLocalReply(user, reply, already
        ? `The visitor asked for ${language === "ja" ? "Japanese" : "English"}; the portfolio was already in it.`
        : `The visitor asked to switch the portfolio to ${language === "ja" ? "Japanese" : "English"} and it was switched.`);
      if (!already) {
        // The page loads under a new route, which mounts a new Carrot; carry the chat over.
        carryCarrotSession({
          open: true,
          messages: [...messages, user, reply].slice(-24),
          completed: [...completed.current],
        });
        window.dispatchEvent(new CustomEvent(localeRequestEvent, { detail: language }));
        void switchLocale(router, locale, pathname, language);
      }
      promptInput.current?.focus({ preventScroll: true });
      return;
    }

    if (activeMenu !== null && messages.some(({ id }) => id === activeMenu)) {
      const choice = readProjectSelection(question) ?? projectMenu.find(({ project }) =>
        guideQuestion(question) === guideQuestion(projects(`${project}.title`)),
      );
      if (choice) {
        const offer = prepareProjectGuide(choice.project);
        const project = projects(`${projectMessageKey(offer.project)}.title`);
        setActiveMenu(null);
        voice.stop();
        addLocalReply(user, {
          id: nextId.current++, role: "assistant", content: t("projects.confirm", { project }),
        }, `The visitor chose ${project} from the project menu and confirmed guidance to its Selected Works row.`);
        setStatus("guiding");
        guideTimer.current = window.setTimeout(() => {
          guideTimer.current = undefined;
          setStatus("idle");
          startGuide(offer.project);
        }, reduced ? 0 : 650);
        return;
      }

      if (/^(?:cancel|never mind|nevermind|キャンセル|やめる)[.!。！]*$/i.test(question)) {
        setActiveMenu(null);
        addLocalReply(user, { id: nextId.current++, role: "assistant", content: t("projects.cancel") });
        return;
      }

      if (isInvalidProjectSelection(question)) {
        addLocalReply(user, {
          id: nextId.current++, role: "assistant", content: t("projects.invalid"),
        });
        return;
      }
    } else if (/^(?:[a-z]|\[[a-z]\])[.!?]*$/i.test(question)) {
      addLocalReply(user, { id: nextId.current++, role: "assistant", content: t("projects.clarify") });
      return;
    }

    const request = { id: nextId.current++, controller: new AbortController() };
    pending.current = request;
    setMessages((current) => [...current, user].slice(-24));
    setStreamingId(request.id);
    setStatus("waiting");

    try {
      const reply = await streamReply(
        recentContext(completed.current, question),
        request.controller.signal,
        locale === "ja" ? "ja" : "en",
        (text, tools) => {
          if (pending.current !== request) return;
          setStatus("streaming");
          const assistant: ChatMessage = { id: request.id, role: "assistant", content: text, tools };
          setMessages((current) => current.at(-1)?.id === request.id
            ? [...current.slice(0, -1), assistant]
            : [...current, assistant].slice(-24)
          );
        },
      );
      if (pending.current !== request) return;
      if (reply.error) setError(t(`errors.${reply.error}`));
      const context = reply.text.trim() || reply.tools.map((entry) => {
        if ("rejected" in entry) return `${entry.rejected} arguments were rejected.`;
        const { result } = entry;
        if ("project" in result) return `${result.name} returned ${result.project}.`;
        if ("section" in result) return `${result.name} returned ${result.section}.`;
        return `${result.name} returned a result.`;
      }).join(" ");
      remember(question, context);
    } catch (cause) {
      if (pending.current !== request) return;
      setMessages((current) => current.filter(({ id }) => id !== request.id && id !== user.id));
      setDraft((current) => current || question);
      setError(t(`errors.${replyErrorMessage(cause)}`));
    } finally {
      if (pending.current === request) {
        pending.current = null;
        setStreamingId(null);
        setStatus("idle");
      }
    }
  }

  return (
    <div className={styles.terminalLayer} ref={viewport} inert={!open}>
      <AnimatePresence>
        {open && (
          <motion.section
            className={styles.terminal}
            role="dialog"
            aria-label="CarrotLLM"
            initial={reduced ? false : { opacity: 0, y: 10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.97 }}
            transition={{ duration: reduced ? 0 : 0.25, ease: motionEase }}
            ref={terminal}
            onPointerMove={moveGesture}
            onPointerUp={endGesture}
            onPointerCancel={endGesture}
            onLostPointerCapture={endGesture}
          >
            <header className={styles.titleBar} onPointerDown={(event) => startGesture(event, "move")}>
              <div className={styles.trafficLights}>
                <button ref={closeButton} type="button" data-color="red" aria-label={t("labels.close")} onClick={() => close()}>×</button>
                <button type="button" data-color="yellow" aria-label={t("labels.minimize")} onClick={() => onHide()}>−</button>
                <button
                  type="button"
                  data-color="green"
                  aria-label={expanded ? t("labels.restore") : t("labels.expand")}
                  aria-pressed={expanded}
                  onClick={() => {
                    windowBox.current = null;
                    setExpanded((current) => !current);
                  }}
                >{expanded ? "−" : "+"}</button>
              </div>
              <h2>CarrotLLM</h2>
              <button type="button" className={styles.reset} aria-label={t("labels.reset")} onClick={reset}>↺</button>
            </header>

            <div className={styles.conversation} ref={scroll} role="log" aria-label={t("labels.conversation")}>
              {messages.length === 0 ? (
                <>
                  <p data-locale-text className={styles.initialized}>{t("labels.initialized")}</p>
                  <div className={styles.suggestions} aria-label={t("labels.suggestions")}>
                    {suggestions.map((question) => (
                      <button type="button" key={question} onClick={() => void send(question)}>
                        <span aria-hidden="true">❯</span> {question}
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                messages.map(({ id, role, content, tools, projectMenu: hasProjectMenu, game, arcade, arcadeGame }) => (
                  <div key={id} className={styles.message} data-role={role}>
                    <span className={styles.messagePrefix} aria-label={role === "assistant" ? t("labels.assistant") : t("labels.visitor")}>
                      {role === "assistant" ? "carrot ~" : "❯"}
                    </span>
                    <div className={styles.messageText}>
                      {!!tools?.length && <ToolLog entries={tools} reduced={reduced} ready={id !== streamingId} onGuide={startGuide} />}
                      {role === "assistant" ? (
                        <Reply text={game ? t("game.intro") : arcade ? t("game.menu") : content} highlight={voice.highlight?.id === id ? voice.highlight : null} localized={hasProjectMenu} />
                      ) : content}
                      {role === "assistant" && !game && !arcade && content.trim() && id !== streamingId && (
                        <button
                          className={styles.listen}
                          type="button"
                          onClick={() => void voice.toggle(id, content)}
                          aria-label={voice.speaking === id
                            ? voice.loading ? t("labels.cancelVoice") : t("labels.stopVoice")
                            : voice.failed === id ? t("labels.retryVoice") : t("labels.listen")}
                          title={voice.failed === id ? t("labels.retryVoice") : undefined}
                        >
                          {voice.speaking === id
                            ? voice.loading ? <span className={styles.spinner} aria-hidden="true" /> : "■"
                            : voice.failed === id ? "↻" : "◖))"}
                        </button>
                      )}
                      {arcade && !arcadeGame && <ArcadeMenu disabled={!arcadeActive || latestArcade?.id !== id || status !== "idle"} onSelect={choice => selectArcade(id, choice)} />}
                      {arcade && arcadeGame && arcadeGame !== "tic" && <Arcade key={arcadeGame} game={arcadeGame} active={open && arcadeActive && latestArcade?.id === id && status === "idle"} onExit={() => selectArcade(id, undefined)} />}
                      {game && (
                        <div className={styles.ticTacToe}>
                          <div className={styles.gameTitle}>{t("game.title")}</div>
                          <div className={styles.gameBoard} role="group" aria-label={t("game.title")}>
                            {game.board.map((mark, index) => (
                              <button key={index} type="button" data-mark={mark ?? undefined}
                                data-winning={winningLine(game.board).includes(index) || undefined}
                                aria-label={t("game.cell", { number: index + 1, mark: mark ?? t("game.empty") })}
                                disabled={status !== "idle" || latestGame?.id !== id || (arcade && !arcadeActive) || game.closed || !!outcome(game.board) || mark !== null}
                                onClick={() => updateGame(id, current => playMove(current, index))}>
                                {mark ?? index + 1}
                              </button>
                            ))}
                          </div>
                          <div className={styles.gameStatus} role="status">{t(game.closed ? "game.closed" : outcome(game.board) === "X" ? "game.win" : outcome(game.board) === "O" ? "game.lose" : outcome(game.board) === "draw" ? "game.draw" : "game.turn")}</div>
                          {latestGame?.id === id && (!arcade || arcadeActive) && (
                            <div className={styles.gameActions}>
                              <button type="button" disabled={status !== "idle"} onClick={() => updateGame(id, () => newGame())}>{t("game.replay")}</button>
                              {arcade ? <button type="button" onClick={() => selectArcade(id, undefined)}>{t("game.back")}</button> : !game.closed && <button type="button" onClick={() => { updateGame(id, current => ({ ...current, closed: true })); promptInput.current?.focus({ preventScroll: true }); }}>{t("game.exit")}</button>}
                            </div>
                          )}
                        </div>
                      )}
                      {hasProjectMenu && (
                        <div className={styles.projectMenu}>
                          <ul aria-label={t("projects.label")}>
                            {projectMenu.map(({ letter, project }) => (
                              <li key={project}>
                                <button data-locale-text type="button" disabled={activeMenu !== id || status !== "idle"} onClick={() => void send(letter)}>
                                  <span>[{letter}]</span> {projects(`${project}.title`)}
                                </button>
                              </li>
                            ))}
                          </ul>
                          <div data-locale-text>{t("projects.hint")}</div>
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
              {thinking && <Thinking reduced={reduced} />}
              {error && <p data-locale-text role="alert" className={styles.error}>{error}</p>}
            </div>

            <form
              className={styles.prompt}
              onSubmit={(event) => { event.preventDefault(); void send(draft); }}
            >
              <span aria-hidden="true">❯</span>
              <input
                ref={promptInput}
                aria-label={t("labels.ask")}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder={t("labels.placeholder")}
                maxLength={chatLimits.userCharacters}
              />
              <button type="submit" aria-label={t("labels.send")} disabled={!draft.trim() || status !== "idle"}>↵</button>
            </form>
            {resizeEdges.map((edge) => (
              <div
                key={edge}
                aria-hidden="true"
                className={styles.resizeHandle}
                data-edge={edge}
                onPointerDown={(event) => startGesture(event, edge)}
              />
            ))}
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
