import React, { useEffect, useState } from "react";
import { useParams, useSearchParams, useNavigate } from "react-router-dom";
import Navbar from "@/components/Navbar";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Users, Compass, MapPin, Calendar } from "lucide-react";
import { formatDateRange } from "@/lib/dates";

/**
 * Supports TWO URL shapes:
 *   • NEW short format: /i/:token       (token from URL param, no tripId needed)
 *   • LEGACY format:    /trip/:id/join?token=XXX
 *
 * Flow:
 *   1. Fetch GET /api/invites/:token to preview the trip (no side-effects, just read).
 *   2. Show the user who invited them, trip name, destination, dates, cover.
 *   3. User clicks "Accetta" → POST /api/invites/:token/accept → navigate to /trip/:id.
 */
export default function JoinTrip() {
  const { id: routeTripId, token: routeToken } = useParams();
  const [params] = useSearchParams();
  const token = routeToken || params.get("token");
  const nav = useNavigate();

  const [state, setState] = useState("loading"); // loading | preview | joining | done | expired | notfound
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    if (!token) { setState("notfound"); return; }
    (async () => {
      try {
        const r = await api.get(`/invites/${token}`);
        setPreview(r.data);
        if (r.data.already_member) {
          setState("done");
        } else {
          setState("preview");
        }
      } catch (e) {
        const code = e.response?.status;
        setState(code === 410 ? "expired" : "notfound");
      }
    })();
  }, [token]);

  const accept = async () => {
    setState("joining");
    try {
      // try new-style endpoint first; fall back to legacy if token-only endpoint isn't there
      let r;
      try {
        r = await api.post(`/invites/${token}/accept`);
      } catch {
        if (!routeTripId) throw new Error("bad invite");
        r = await api.post(`/trips/${routeTripId}/accept-invite`, null, { params: { token } });
      }
      toast.success(`Ti sei unito a "${r.data.title || preview?.title || "viaggio"}"`);
      nav(`/trip/${r.data.trip_id || routeTripId}`);
    } catch (e) {
      toast.error(e.response?.data?.detail || "Invito non valido");
      setState("expired");
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="max-w-xl mx-auto px-6 py-16" data-testid="join-trip-page">
        {state === "loading" && (
          <div className="h-64 rounded-3xl bg-muted animate-pulse" />
        )}

        {state === "preview" && preview && (
          <div className="rounded-3xl overflow-hidden border border-border bg-card">
            {preview.cover_image && (
              <div className="relative h-48">
                <img src={preview.cover_image} alt="" className="absolute inset-0 w-full h-full object-cover" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent" />
              </div>
            )}
            <div className="p-6 sm:p-8">
              <div className="flex items-center gap-3 mb-5">
                {preview.inviter_picture
                  ? <img src={preview.inviter_picture} alt="" className="w-10 h-10 rounded-full" />
                  : <div className="w-10 h-10 rounded-full bg-secondary flex items-center justify-center"><Users size={18} /></div>}
                <div>
                  <p className="label-caps text-xs">Invito</p>
                  <p className="text-sm"><strong>{preview.inviter_name || "Un amico"}</strong> ti ha invitato a pianificare</p>
                </div>
              </div>
              <h1 className="font-display text-4xl sm:text-5xl tracking-tight">{preview.title}</h1>
              <div className="mt-3 flex flex-wrap gap-4 text-sm text-muted-foreground">
                {preview.destination && <span className="flex items-center gap-1"><MapPin size={14} /> {preview.destination}</span>}
                {preview.start_date && <span className="flex items-center gap-1"><Calendar size={14} /> {formatDateRange(preview.start_date, preview.end_date)}</span>}
                {preview.vibe && <span className="label-caps">{preview.vibe}</span>}
              </div>
              <p className="mt-6 text-sm text-muted-foreground leading-relaxed">
                Accettando l'invito potrai aggiungere tappe, fare check-in, caricare foto e registrare spese insieme agli altri collaboratori. Puoi uscire dal viaggio in qualsiasi momento.
              </p>
              <div className="mt-7 flex gap-3 flex-wrap">
                <Button onClick={accept} className="rounded-full bg-[var(--terracotta)] hover:bg-[#C46B4D] text-white h-11 px-6" data-testid="join-accept-btn">
                  <Compass size={14} className="mr-2" /> Accetta e apri
                </Button>
                <Button variant="outline" onClick={() => nav("/dashboard")} className="rounded-full h-11 px-6" data-testid="join-decline-btn">
                  Non ora
                </Button>
              </div>
            </div>
          </div>
        )}

        {state === "joining" && (
          <div className="text-center py-12">
            <div className="inline-block w-8 h-8 border-2 border-[var(--terracotta)] border-t-transparent rounded-full animate-spin" />
            <p className="mt-4 text-muted-foreground">Ti aggiungo al viaggio…</p>
          </div>
        )}

        {state === "done" && preview && (
          <div className="rounded-3xl border border-border bg-card p-8 text-center" data-testid="join-done">
            <h1 className="font-display text-4xl tracking-tight">Sei già dentro</h1>
            <p className="text-muted-foreground mt-3">Fai parte di <strong>{preview.title}</strong>.</p>
            <Button
              onClick={() => nav(`/trip/${preview.trip_id}`)}
              className="mt-6 rounded-full bg-[var(--terracotta)] hover:bg-[#C46B4D] text-white h-11 px-6"
              data-testid="join-open-btn"
            >
              <Compass size={14} className="mr-2" /> Apri il viaggio
            </Button>
          </div>
        )}

        {(state === "expired" || state === "notfound") && (
          <div className="rounded-3xl border border-border bg-card p-8 text-center" data-testid="join-error">
            <h1 className="font-display text-4xl tracking-tight">
              {state === "expired" ? "Invito scaduto" : "Invito non trovato"}
            </h1>
            <p className="text-muted-foreground mt-3">
              Questo link non è più valido. Chiedi al proprietario del viaggio di generartene uno nuovo.
            </p>
            <Button
              onClick={() => nav("/dashboard")}
              variant="outline"
              className="mt-6 rounded-full h-11 px-6"
              data-testid="join-back-btn"
            >
              Torna ai miei viaggi
            </Button>
          </div>
        )}
      </main>
    </div>
  );
}
