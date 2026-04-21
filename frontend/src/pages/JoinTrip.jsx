import React, { useEffect, useState } from "react";
import { useParams, useSearchParams, useNavigate } from "react-router-dom";
import Navbar from "@/components/Navbar";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Users, Compass } from "lucide-react";

export default function JoinTrip() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const token = params.get("token");
  const nav = useNavigate();
  const [state, setState] = useState("idle"); // idle | joining | done | error
  const [trip, setTrip] = useState(null);

  useEffect(() => {
    if (!token) { setState("error"); return; }
    setState("joining");
    (async () => {
      try {
        const r = await api.post(`/trips/${id}/accept-invite`, null, { params: { token } });
        if (r.data.already_owner) {
          toast.info("Sei già il proprietario del viaggio");
          nav(`/trip/${id}`);
          return;
        }
        setTrip({ id: r.data.trip_id, title: r.data.title });
        setState("done");
        toast.success(`Ti sei unito a "${r.data.title}"`);
      } catch (e) {
        setState("error");
        toast.error(e.response?.data?.detail || "Invito non valido");
      }
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, token]);

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="max-w-xl mx-auto px-6 py-20 text-center" data-testid="join-trip-page">
        <div className="mx-auto w-20 h-20 rounded-full bg-[var(--terracotta)] text-white flex items-center justify-center mb-6">
          <Users size={34} />
        </div>

        {state === "joining" && (
          <>
            <h1 className="font-display text-4xl tracking-tight">Ti sto aggiungendo al viaggio…</h1>
            <p className="text-muted-foreground mt-3">Un attimo, stiamo verificando il tuo invito.</p>
          </>
        )}

        {state === "done" && (
          <>
            <h1 className="font-display text-5xl tracking-tight">Benvenuto!</h1>
            <p className="text-muted-foreground mt-3">
              Ora puoi collaborare al viaggio <strong>{trip?.title}</strong>.
            </p>
            <Button
              onClick={() => nav(`/trip/${id}`)}
              className="mt-8 rounded-full bg-[var(--terracotta)] hover:bg-[#C46B4D] text-white h-11 px-6"
              data-testid="join-open-btn"
            >
              <Compass size={14} className="mr-2" /> Apri il viaggio
            </Button>
          </>
        )}

        {state === "error" && (
          <>
            <h1 className="font-display text-4xl tracking-tight">Invito non valido</h1>
            <p className="text-muted-foreground mt-3">
              Il link che hai usato è scaduto o revocato. Chiedi al proprietario del viaggio di generartene uno nuovo.
            </p>
            <Button
              onClick={() => nav("/dashboard")}
              variant="outline"
              className="mt-8 rounded-full h-11 px-6"
              data-testid="join-back-btn"
            >
              Torna ai miei viaggi
            </Button>
          </>
        )}
      </main>
    </div>
  );
}
