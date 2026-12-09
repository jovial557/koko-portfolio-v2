import { consumeStream, createUIMessageStreamResponse, isStepCount, streamText, toUIMessageStream } from "ai";
import { chatErrors, chatLimits, type ConversationMessage } from "@/lib/carrot/chat-contract";
import { carrotModel } from "@/lib/carrot/model";
import { carrotInstructions } from "@/lib/carrot/personality";
import { checkCarrotRateLimit } from "@/lib/carrot/rate-limit";
import { portfolioTools } from "@/lib/carrot/tools";

const responseHeaders = { "Cache-Control": "no-store" };

function crossOriginHeaders(origin: string | null): Record<string, string> | null {
  if (!origin) return null;
  const origins = (process.env.CARROT_CHAT_PREVIEW_ORIGINS ?? "").split(",").map((value) => value.trim());
  if (origin !== "https://konatsukoko.com" && (!origin.startsWith("https://") || !origins.includes(origin))) return null;
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Expose-Headers": "Retry-After, X-Vercel-AI-UI-Message-Stream",
    Vary: "Origin",
  };
}

export function OPTIONS(request: Request) {
  const cors = process.env.CARROT_CHAT_STANDALONE === "1"
    ? crossOriginHeaders(request.headers.get("origin"))
    : null;
  return new Response(null, {
    status: cors ? 204 : 403,
    headers: { ...responseHeaders, Vary: "Origin", ...cors },
  });
}

async function readBody(request: Request): Promise<unknown> {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(text + decoder.decode());
      bytes += value.byteLength;
      if (bytes > chatLimits.bodyBytes) throw new RangeError("Request body too large");
      text += decoder.decode(value, { stream: true });
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

function parseMessages(body: unknown): ConversationMessage[] | null {
  if (!body || typeof body !== "object" || !("messages" in body)) return null;
  const candidates = body.messages;
  if (!Array.isArray(candidates) || !candidates.length || candidates.length > chatLimits.messages) return null;

  let totalLength = 0;
  const messages: ConversationMessage[] = [];
  for (const [index, item] of candidates.entries()) {
    const role = index % 2 === 0 ? "user" : "assistant";
    if (!item || typeof item !== "object" || item.role !== role || typeof item.content !== "string") return null;
    const limit = role === "user" ? chatLimits.userCharacters : chatLimits.assistantCharacters;
    if (item.content.length > limit || !item.content.trim()) return null;
    totalLength += item.content.length;
    if (totalLength > chatLimits.contextCharacters) return null;
    messages.push({ role, content: item.content.trim() });
  }
  return messages.at(-1)?.role === "user" ? messages : null;
}

function safeStreamError(error: unknown) {
  const status = error && typeof error === "object" && "statusCode" in error ? error.statusCode : null;
  if (status === 429 || status === 402) return chatErrors.rateLimit;
  if (status === 408 || status === 504) return chatErrors.timeout;
  return chatErrors.unavailable;
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const standalone = process.env.CARROT_CHAT_STANDALONE === "1";
  const cors = standalone ? crossOriginHeaders(origin) : null;
  const headers = { ...responseHeaders, ...(standalone ? { Vary: "Origin" } : {}), ...cors };
  function errorResponse(message: string, status: number, extra?: Record<string, string>) {
    return Response.json({ error: message }, { status, headers: { ...headers, ...extra } });
  }

  if (standalone ? !cors : (
    request.headers.get("sec-fetch-site") === "cross-site" || (origin && origin !== new URL(request.url).origin)
  )) {
    return errorResponse(chatErrors.invalid, 403);
  }
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    return errorResponse(chatErrors.invalid, 415);
  }
  if (Number(request.headers.get("content-length")) > chatLimits.bodyBytes) {
    return errorResponse(chatErrors.invalid, 413);
  }

  let messages: ConversationMessage[] | null;
  let japanese = false;
  try {
    const body = await readBody(request);
    messages = parseMessages(body);
    // The language the visitor is viewing the portfolio in.
    japanese = !!body && typeof body === "object" && "locale" in body && body.locale === "ja";
  } catch (error) {
    return errorResponse(chatErrors.invalid, error instanceof RangeError ? 413 : 400);
  }
  if (!messages) return errorResponse(chatErrors.invalid, 400);

  const limit = checkCarrotRateLimit();
  if (limit?.status === 429) return errorResponse(chatErrors.rateLimit, 429, { "Retry-After": limit.retryAfter });
  // On Vercel the Gateway SDK also resolves OIDC from the trusted request context.
  const missingLocalCredentials = process.env.VERCEL !== "1"
    && !process.env.AI_GATEWAY_API_KEY && !process.env.VERCEL_OIDC_TOKEN;
  if (limit?.status === 503 || missingLocalCredentials) {
    return errorResponse(chatErrors.unavailable, 503);
  }

  try {
    const latestQuestion = messages[messages.length - 1].content;
    // Use the actual question as well as the UI locale, so stale or missing
    // locale information cannot turn a Japanese question into an English reply.
    const japaneseQuestion = /[\u3040-\u30ff\u3400-\u9fff\uff66-\uff9f]/u.test(latestQuestion);
    const replyInJapanese = japaneseQuestion || japanese;
    const replyLanguage = replyInJapanese
      ? "回答言語は日本語です。英語で書かれた作品情報や過去の会話、ツールの結果も、日本語で自然に説明してください。回答の本文は最初から最後まで日本語で書いてください。作品名などの固有名詞は原語でも構いません。利用者が明示的に英語での回答を求めた場合のみ英語で回答してください。"
      : "Reply in natural English unless the visitor explicitly requests another language.";
    const result = streamText({
      model: carrotModel.id,
      system: `${replyLanguage}\n\n${carrotInstructions}\n\n${replyLanguage}`,
      messages,
      tools: portfolioTools,
      stopWhen: isStepCount(2),
      prepareStep: ({ stepNumber }) => stepNumber > 0 ? { toolChoice: "none" } : undefined,
      abortSignal: request.signal,
      maxOutputTokens: carrotModel.maxOutputTokens,
      timeout: carrotModel.timeout,
      maxRetries: 0,
      onError: () => {}, // SDK errors can carry the prompt or provider response.
    });
    return createUIMessageStreamResponse({
      stream: toUIMessageStream({
        stream: result.stream,
        sendReasoning: false,
        onError: safeStreamError,
      }),
      consumeSseStream: consumeStream,
      headers,
    });
  } catch (error) {
    const message = safeStreamError(error);
    return errorResponse(message, message === chatErrors.rateLimit ? 429 : message === chatErrors.timeout ? 504 : 502);
  }
}
