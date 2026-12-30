// The line between this tab and the band's own Claude, through the host's /api/studio-agent (host
// side: mypb-saas web/code_next/lib/studio-relay.ts). Orders come in by server-sent events, results
// go back by POST. No key = no line. Outside the host (dev server alone) the routes do not exist and
// the button stays hidden.

import { create } from "zustand";

const API = "/api/studio-agent";
const RETRY_MS = 10_000;

export type LineState = "hidden" | "off" | "connecting" | "on" | "elsewhere";
/** What the band reads and accepts before the key is made: the host's words, shown as they are. */
export interface ClaudeTerms { version: string; paragraphs: string[]; accept: string; conditionsTitle: string; conditions: string[] }
export const useClaudeLine = create<{ state: LineState; busy: number; terms: ClaudeTerms | null }>(() => ({ state: "hidden", busy: 0, terms: null }));

const tabId = crypto.randomUUID();
/** Calls already taken: the host sends the unanswered ones again after a cut. */
const seen = new Set<string>();
let line: EventSource | null = null;
let retry: ReturnType<typeof setTimeout> | undefined;
/** The band that opened this page. If another one signs in, in this browser, the line stays cut until
 * a reload: the project on screen is not theirs. */
let account: string | null = null;
const url = (path: string, query = "") => `${API}/${path}?account=${account}${query}`;

async function post(id: string, result: unknown): Promise<void> {
  let body = JSON.stringify({ id, ...(result as object) });
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch(url("result"), { method: "POST", headers: { "Content-Type": "application/json" }, body }).catch(() => null);
    if (res && (res.ok || [404, 409].includes(res.status))) return;
    // Refused as it is (too big): say so, or Claude waits for an answer that never comes.
    if (res && [400, 413].includes(res.status))
      body = JSON.stringify({ id, content: [{ type: "text", text: "Done, but the answer was too large to send. Ask for less at a time (a shorter range, fewer pictures)." }], isError: true });
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
  }
}

function open(): void {
  clearTimeout(retry);
  line?.close();
  useClaudeLine.setState({ state: "connecting" });
  const es = (line = new EventSource(url("stream", `&tab=${tabId}`)));
  es.onopen = () => useClaudeLine.setState({ state: "on" });
  es.addEventListener("call", (event) => {
    const call = JSON.parse((event as MessageEvent<string>).data) as { id: string; name: string; args: Record<string, unknown> };
    if (seen.has(call.id)) return;
    seen.add(call.id);
    useClaudeLine.setState((s) => ({ busy: s.busy + 1 }));
    // Loaded on the first call: the welcome page listens too, without the editor's weight.
    void import("./tools")
      .then((tools) => tools.runTool(call.name, call.args))
      .catch(() => ({ content: [{ type: "text", text: "The studio page is out of date: ask the person to reload it." }], isError: true }))
      .then((result) => post(call.id, result))
      .finally(() => useClaudeLine.setState((s) => ({ busy: s.busy - 1 })));
  });
  es.addEventListener("replaced", () => {
    es.close();
    useClaudeLine.setState({ state: "elsewhere" });
  });
  es.onerror = () => {
    if (line !== es) return;
    useClaudeLine.setState({ state: "connecting" });
    // The browser retries by itself, except after a refusal (signed out, access closed).
    if (es.readyState === EventSource.CLOSED) retry = setTimeout(() => void start(), RETRY_MS);
  };
}

function close(): void {
  clearTimeout(retry);
  line?.close();
  line = null;
  useClaudeLine.setState({ state: "off" });
}

/** On page load, and when this tab takes the line back. */
export async function start(): Promise<void> {
  const res = await fetch(`${API}/key`).catch(() => null);
  const body = res?.ok ? ((await res.json().catch(() => null)) as { hasKey?: boolean; account?: string; terms?: ClaudeTerms } | null) : null;
  if (body?.account) {
    account ??= body.account;
    if (account !== body.account) {
      line?.close();
      useClaudeLine.setState({ state: "hidden" });
      return;
    }
    useClaudeLine.setState({ terms: body.terms ?? null });
  }
  if (body?.hasKey) open();
  else if (body) close();
  else if (useClaudeLine.getState().state !== "hidden") retry = setTimeout(() => void start(), RETRY_MS);
}

/** `accepted` = the version of the terms the band just accepted on screen. */
export async function createKey(accepted: string): Promise<{ key: string; url: string }> {
  const res = await fetch(url("key"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accepted }) });
  if (!res.ok) throw new Error("La clé n'a pas pu être créée. Recharge la page, puis réessaie.");
  const made = (await res.json()) as { key: string; url: string };
  open();
  return made;
}

export async function removeKey(): Promise<void> {
  const res = await fetch(url("key"), { method: "DELETE" });
  if (!res.ok) throw new Error("Ton IA n'a pas pu être débranchée. Recharge la page, puis réessaie.");
  close();
}
