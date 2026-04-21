import React, { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { Copy, Mail, Link as LinkIcon, X, UserMinus, Crown } from "lucide-react";

export default function CollaboratorsModal({ open, onClose, trip, currentUserId }) {
  const [data, setData] = useState({ owner: null, collaborators: [], pending_invites: [], is_owner: false });
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [lastLink, setLastLink] = useState(null);

  const load = async () => {
    try {
      const r = await api.get(`/trips/${trip.id}/collaborators`);
      setData(r.data);
    } catch {}
  };

  useEffect(() => {
    if (open) { load(); setEmail(""); setLastLink(null); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, trip.id]);

  const baseUrl = (typeof window !== "undefined") ? window.location.origin : "";

  const createInvite = async (withEmail) => {
    setBusy(true);
    try {
      const body = { base_url: baseUrl };
      if (withEmail) {
        if (!email || !email.includes("@")) { toast.error("Email non valida"); setBusy(false); return; }
        body.email = email;
      }
      const r = await api.post(`/trips/${trip.id}/invites`, body);
      setLastLink(r.data.link);
      if (withEmail) {
        toast[r.data.email_sent ? "success" : "warning"](
          r.data.email_sent ? "Email inviata" : "Email non configurata — condividi il link manualmente"
        );
        setEmail("");
      } else {
        // auto-copy the link for convenience
        try {
          await navigator.clipboard.writeText(r.data.link);
          toast.success("Link creato e copiato negli appunti");
        } catch {
          toast.success("Link creato");
        }
      }
      load();
    } catch { toast.error("Errore"); }
    finally { setBusy(false); }
  };

  const copyLink = async (link) => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Link copiato negli appunti");
    } catch {
      toast.error("Impossibile copiare");
    }
  };

  const removeCollaborator = async (uid) => {
    try {
      await api.delete(`/trips/${trip.id}/collaborators/${uid}`);
      toast.success("Collaboratore rimosso");
      load();
    } catch { toast.error("Errore"); }
  };

  const revokeInvite = async (token) => {
    try {
      await api.delete(`/trips/${trip.id}/invites/${token}`);
      toast.success("Invito revocato");
      load();
    } catch { toast.error("Errore"); }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto" data-testid="collaborators-modal">
        <DialogHeader>
          <DialogTitle className="font-display text-3xl tracking-tight">Collaboratori</DialogTitle>
          <DialogDescription>
            Invita amici a pianificare questo viaggio con te. Potranno aggiungere tappe, spese, foto e fare check-in.
          </DialogDescription>
        </DialogHeader>

        {/* Owner + collaborators */}
        <div className="space-y-2 mt-2 min-w-0">
          {data.owner && (
            <div className="flex items-center gap-3 p-3 rounded-2xl border border-border bg-card min-w-0" data-testid="collab-owner">
              {data.owner.picture
                ? <img src={data.owner.picture} alt="" className="w-8 h-8 rounded-full flex-shrink-0" />
                : <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center text-xs flex-shrink-0">{data.owner.name?.[0]}</div>}
              <div className="flex-1 min-w-0">
                <div className="font-medium text-sm truncate">{data.owner.name}</div>
                <div className="text-xs text-muted-foreground truncate">{data.owner.email}</div>
              </div>
              <span className="text-xs flex items-center gap-1 text-[var(--terracotta)] flex-shrink-0"><Crown size={12} /> Proprietario</span>
            </div>
          )}
          {data.collaborators.map(c => (
            <div key={c.user_id} className="flex items-center gap-3 p-3 rounded-2xl border border-border min-w-0" data-testid={`collab-${c.user_id}`}>
              {c.picture
                ? <img src={c.picture} alt="" className="w-8 h-8 rounded-full flex-shrink-0" />
                : <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center text-xs flex-shrink-0">{c.name?.[0]}</div>}
              <div className="flex-1 min-w-0">
                <div className="font-medium text-sm truncate">{c.name}</div>
                <div className="text-xs text-muted-foreground truncate">{c.email}</div>
              </div>
              {data.is_owner && (
                <button onClick={() => removeCollaborator(c.user_id)} className="text-muted-foreground hover:text-destructive flex-shrink-0" title="Rimuovi" data-testid={`collab-remove-${c.user_id}`}>
                  <UserMinus size={14} />
                </button>
              )}
            </div>
          ))}
          {data.collaborators.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-2">Nessun altro collaboratore ancora.</p>
          )}
        </div>

        {data.is_owner && (
          <>
            {/* Invite new */}
            <div className="border-t border-border pt-4 mt-2">
              <p className="label-caps mb-3">Invita una persona</p>
              <div className="flex gap-2 min-w-0">
                <Input
                  type="email"
                  placeholder="email@esempio.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  className="h-10 rounded-xl flex-1 min-w-0"
                  data-testid="collab-email-input"
                />
                <Button onClick={() => createInvite(true)} disabled={busy} className="rounded-full bg-[var(--terracotta)] hover:bg-[#C46B4D] text-white h-10 flex-shrink-0" data-testid="collab-invite-email-btn">
                  <Mail size={14} className="mr-1" /> Invia
                </Button>
              </div>
              <div className="mt-2">
                <Button onClick={() => createInvite(false)} disabled={busy} variant="outline" className="rounded-full h-9 w-full" data-testid="collab-create-link-btn">
                  <LinkIcon size={14} className="mr-2" /> Genera link condivisibile
                </Button>
              </div>

              {lastLink && (
                <div className="mt-3 rounded-2xl border border-[var(--terracotta)]/30 bg-[var(--terracotta)]/5 p-3 min-w-0" data-testid="collab-last-link">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="label-caps text-[10px]">Link appena creato</span>
                    <button
                      onClick={() => copyLink(lastLink)}
                      className="inline-flex items-center gap-1 text-[11px] text-[var(--terracotta)] hover:underline flex-shrink-0"
                      data-testid="collab-copy-link"
                    >
                      <Copy size={11} /> Copia
                    </button>
                  </div>
                  <div className="text-[11px] font-mono text-muted-foreground break-all leading-snug">
                    {lastLink}
                  </div>
                </div>
              )}
            </div>

            {/* Pending invites */}
            {data.pending_invites.length > 0 && (
              <div className="border-t border-border pt-4 mt-2">
                <div className="flex items-center justify-between mb-2">
                  <p className="label-caps">Inviti in attesa</p>
                  <span className="text-xs text-muted-foreground">{data.pending_invites.length}</span>
                </div>
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {data.pending_invites.map(inv => (
                    <div key={inv.token} className="flex items-center gap-2 text-xs p-2 rounded-xl bg-secondary/50 min-w-0" data-testid={`pending-${inv.token}`}>
                      <span className="flex-1 min-w-0 truncate">
                        {inv.email || "link pubblico"}
                        <span className="font-mono text-muted-foreground ml-1">· {inv.token.slice(0, 10)}…</span>
                      </span>
                      <button
                        onClick={() => copyLink(`${baseUrl}/trip/${trip.id}/join?token=${inv.token}`)}
                        className="text-muted-foreground hover:text-foreground flex-shrink-0"
                        title="Copia link"
                      >
                        <Copy size={12} />
                      </button>
                      <button onClick={() => revokeInvite(inv.token)} className="text-muted-foreground hover:text-destructive flex-shrink-0" title="Revoca">
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {!data.is_owner && data.owner && currentUserId && (
          <div className="border-t border-border pt-4 mt-2">
            <Button
              variant="outline"
              className="rounded-full text-destructive border-destructive/30 hover:bg-destructive/10 w-full"
              onClick={async () => {
                if (!window.confirm("Vuoi davvero lasciare questo viaggio?")) return;
                try {
                  await api.post(`/trips/${trip.id}/leave`);
                  toast.success("Hai lasciato il viaggio");
                  onClose();
                  window.location.href = "/dashboard";
                } catch { toast.error("Errore"); }
              }}
              data-testid="collab-leave-btn"
            >
              Lascia il viaggio
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
