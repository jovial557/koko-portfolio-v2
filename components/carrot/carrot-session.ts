// A language switch loads the page under a new route. That mounts a new Carrot,
// and Next keeps the previous route's Carrot alive but hidden, so going back
// reveals an older conversation. When Carrot itself asks for the switch, the
// latest chat is published here and whichever Carrot is on screen picks it up.

import type { ConversationMessage } from "@/lib/carrot/chat-contract";
import type { GameState } from "./tic-tac-toe";
import type { ArcadeGame } from "./arcade";

export type SessionMessage = ConversationMessage & { id: number; tools?: unknown[]; projectMenu?: true; game?: GameState; arcade?: true; arcadeGame?: ArcadeGame };
export type CarrotSession = {
  version: number;
  open: boolean;
  messages: SessionMessage[];
  completed: ConversationMessage[];
  expires: number;
};

let session: CarrotSession | null = null;
let version = 0;

export function carryCarrotSession(next: Pick<CarrotSession, "open" | "messages" | "completed">) {
  session = { ...next, version: ++version, expires: Date.now() + 15000 };
}

export function peekCarrotSession() {
  if (session && session.expires < Date.now()) session = null;
  return session;
}
