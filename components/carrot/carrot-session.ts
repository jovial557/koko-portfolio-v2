// A language switch loads the page under a new route, which mounts a new Carrot.
// When Carrot itself asks for the switch, the open chat is carried across so the
// visitor keeps the conversation instead of starting over.

import type { ConversationMessage } from "@/lib/carrot/chat-contract";

export type SessionMessage = ConversationMessage & { id: number; tools?: unknown[]; projectMenu?: true };
export type CarrotSession = { open: boolean; messages: SessionMessage[]; completed: ConversationMessage[]; expires: number };

let session: CarrotSession | null = null;

export function carryCarrotSession(next: Omit<CarrotSession, "expires">) {
  session = { ...next, expires: Date.now() + 15000 };
}

/** Does not consume: React may run initializers twice in development. */
export function peekCarrotSession() {
  if (session && session.expires < Date.now()) session = null;
  return session;
}

export function dropCarrotSession() {
  session = null;
}
