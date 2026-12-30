import { useState, type ReactNode } from "react";
import { Dialog, DialogContent, DialogTitle } from "@openreel/ui";
import { Check, Copy, Sparkles } from "@/icons/lucide-compat";
import { createKey, removeKey, start, useClaudeLine, type ClaudeTerms } from "./connection";

const BRAND = import.meta.env.VITE_BRAND_NAME || "Studio";

function CopyLine({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <div className="mb-1 text-[12px] font-semibold text-fg-2">{label}</div>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-md border border-border bg-bg-2 px-2.5 py-2 text-[12px] text-fg">{value}</code>
        <button type="button" aria-label={`Copier : ${label}`}
          onClick={() => void navigator.clipboard.writeText(value).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}
          className="flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-border-strong bg-bg-2 px-3 text-[12px] font-semibold text-fg hover:bg-hover">
          {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
          {copied ? "Copié" : "Copier"}
        </button>
      </div>
    </div>
  );
}

/** The host's **bold** and [text](/path), nothing else. */
function marked(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\(\/[^)\s]*\))/).map((part, i) => {
    if (part.startsWith("**")) return <strong key={i} className="text-fg">{part.slice(2, -2)}</strong>;
    const link = /^\[([^\]]+)\]\((\/[^)\s]*)\)$/.exec(part);
    return link ? <a key={i} href={link[2]} target="_blank" rel="noreferrer" className="underline hover:text-fg">{link[1]}</a> : part;
  });
}

function Conditions({ terms }: { terms: ClaudeTerms }) {
  return (
    <details className="rounded-md border border-border bg-bg-2 px-3 py-2">
      <summary className="cursor-pointer text-[13px] font-semibold text-fg">Lire les conditions du branchement</summary>
      <div className="mt-3 max-h-64 space-y-3 overflow-y-auto pr-2 text-[12px]">
        <p className="font-semibold text-fg">{terms.conditionsTitle}</p>
        {terms.conditions.map((c) => <p key={c}>{marked(c)}</p>)}
      </div>
    </details>
  );
}

const primary = "h-10 rounded-[8px] bg-accent px-4 text-[13px] font-semibold text-white disabled:opacity-50";
const quiet = "h-10 rounded-[8px] border border-border-strong bg-bg-2 px-4 text-[13px] font-semibold text-fg hover:bg-hover disabled:opacity-50";

/** « Brancher mon IA » (owner 2026-12-30): the band's own Claude, or another MCP client, edits in this tab. Hidden outside the host. */
export function ClaudeButton() {
  const { state, busy, terms } = useClaudeLine();
  const [accepted, setAccepted] = useState(false);
  const [renewing, setRenewing] = useState(false);
  const [open, setOpen] = useState(false);
  const [made, setMade] = useState<{ key: string; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  if (state === "hidden") return null;

  const run = async (job: () => Promise<void>) => {
    setError(null);
    setWaiting(true);
    try { await job(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setWaiting(false); }
  };
  const label = state === "off" ? "Brancher mon IA" : busy > 0 ? "Ton IA travaille…" : state === "on" ? "IA branchée" : state === "elsewhere" ? "Ton IA est sur un autre onglet" : "Connexion…";

  // A first key, or a new one: the same words are read and accepted each time a key is made.
  const asking = !made && terms !== null && (state === "off" || renewing);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} title="Fais monter ta vidéo par ton IA"
        className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-[8px] border border-border-strong bg-bg-2 px-3 text-[13px] font-semibold text-fg hover:bg-hover">
        <Sparkles size={16} aria-hidden className={busy > 0 ? "animate-pulse text-primary" : state === "on" ? "text-primary" : undefined} />
        <span className="hidden lg:inline" aria-live="polite">{label}</span>
      </button>
      {/* The key is shown once: leaving forgets it. */}
      <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) { setMade(null); setAccepted(false); setRenewing(false); } }}>
        <DialogContent aria-describedby={undefined} className="max-h-[90vh] overflow-y-auto">
          <DialogTitle>{asking ? "Fais monter ta vidéo par ton IA" : made ? "Branche ton IA" : label}</DialogTitle>
          <div className="min-w-0 space-y-4 text-[13px] leading-relaxed text-fg-2">
            {made ? (
              <>
                <p>Copie la clé maintenant : elle ne s'affichera plus.</p>
                <CopyLine label="Adresse" value={made.url} />
                <CopyLine label="Clé" value={made.key} />
                <ol className="list-decimal space-y-1 pl-5">
                  <li>Dans Claude, ouvre Paramètres, puis Connecteurs, puis « Ajouter un connecteur personnalisé ».</li>
                  <li>Nom : {BRAND}. Colle l'adresse, choisis « Clé API » et colle la clé.</li>
                  <li>Reviens ici, ajoute tes vidéos et laisse cet onglet ouvert.</li>
                  <li>Dis à Claude : « Monte-moi un Reel de 30 secondes avec mes vidéos dans {BRAND} ».</li>
                </ol>
                <CopyLine label="Tu utilises Claude Code ? Colle cette commande" value={`claude mcp add --transport http ${BRAND.toLowerCase()} ${made.url} --header "Authorization: Bearer ${made.key}"`} />
              </>
            ) : asking ? (
              <>
                {terms.paragraphs.map((p, i) => <p key={p} className={i === 0 ? "font-semibold text-fg" : undefined}>{p}</p>)}
                <Conditions terms={terms} />
                <label className="flex cursor-pointer items-start gap-2 text-fg">
                  <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-accent" />
                  <span>{terms.accept}</span>
                </label>
              </>
            ) : state === "elsewhere" ? (
              <p>Ton IA travaille dans le dernier studio ouvert.</p>
            ) : (
              <>
                <p>Laisse cet onglet ouvert et parle à ton IA. Tu as perdu la clé ? Fais-en une nouvelle : l'ancienne ne marchera plus.</p>
                {terms && <Conditions terms={terms} />}
              </>
            )}
            {error && <p role="alert" className="text-red-400">{error}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              {made ? (
                <button type="button" className={primary} onClick={() => { setOpen(false); setMade(null); setAccepted(false); setRenewing(false); }}>C'est fait</button>
              ) : asking ? (
                <button type="button" className={primary} disabled={waiting || !accepted} onClick={() => void run(async () => setMade(await createKey(terms.version)))}>Créer ma clé</button>
              ) : (
                <>
                  <button type="button" className={quiet} disabled={waiting} onClick={() => void run(removeKey)}>Débrancher mon IA</button>
                  {state === "elsewhere"
                    ? <button type="button" className={primary} onClick={() => void start()}>Le faire travailler ici</button>
                    : <button type="button" className={quiet} disabled={waiting} onClick={() => setRenewing(true)}>Nouvelle clé</button>}
                </>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
