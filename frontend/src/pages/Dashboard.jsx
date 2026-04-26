import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Navbar from "@/components/Navbar";
import { api } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Calendar, MapPin, Pencil, Plus, Sparkles, Trash2, Users } from "lucide-react";
import { formatDate } from "@/lib/dates";
import EditTripDialog from "@/components/EditTripDialog";
import { toast } from "sonner";

const VIBE_COVERS = {
  adventure: "https://images.unsplash.com/photo-1692685820422-61b43dff3fca?crop=entropy&cs=srgb&fm=jpg&q=85&w=1200",
  relax: "https://images.unsplash.com/photo-1693812049402-aa914fe44074?crop=entropy&cs=srgb&fm=jpg&q=85&w=1200",
  budget: "https://images.pexels.com/photos/7968957/pexels-photo-7968957.jpeg?auto=compress&cs=tinysrgb&w=1200",
  luxury: "https://images.pexels.com/photos/14150566/pexels-photo-14150566.jpeg?auto=compress&cs=tinysrgb&w=1200",
};
const EMPTY = "https://images.pexels.com/photos/18130083/pexels-photo-18130083.jpeg?auto=compress&cs=tinysrgb&w=1200";

export default function Dashboard() {
  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [toDelete, setToDelete] = useState(null);
  const [toEdit, setToEdit] = useState(null);
  const { user } = useAuth();
  const nav = useNavigate();

  useEffect(() => { load(); }, []);

  const load = async () => {
    setLoading(true);
    try {
      const r = await api.get("/trips");
      setTrips(r.data);
    } catch (e) {
      toast.error("Impossibile caricare i viaggi");
    } finally {
      setLoading(false);
    }
  };

  const onDelete = async () => {
    if (!toDelete) return;
    try {
      await api.delete(`/trips/${toDelete.id}`);
      toast.success("Viaggio eliminato");
      setToDelete(null);
      load();
    } catch { toast.error("Impossibile eliminare"); }
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10" data-testid="dashboard-page">
        <div className="flex items-end justify-between flex-wrap gap-4 mb-10">
          <div>
            <p className="label-caps mb-2">I tuoi viaggi</p>
            <h1 className="font-display text-5xl sm:text-6xl tracking-tight leading-[1.02]">
              Ciao, {user?.name?.split(" ")[0] || "Viaggiatore"}.
            </h1>
            <p className="text-muted-foreground mt-2 max-w-xl">I tuoi viaggi curati. Trascina, pianifica e ottimizza ogni giorno del percorso.</p>
          </div>
          <Button onClick={() => nav("/trip/new")} className="rounded-full bg-[var(--terracotta)] hover:bg-[#C46B4D] text-white h-11 px-6" data-testid="dashboard-new-trip-btn">
            <Plus size={16} className="mr-2" /> Nuovo viaggio
          </Button>
        </div>

        {loading ? (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[0,1,2].map(i => (
              <div key={i} className="h-64 rounded-3xl bg-muted animate-pulse" />
            ))}
          </div>
        ) : trips.length === 0 ? (
          <div className="rounded-3xl overflow-hidden relative grain" data-testid="dashboard-empty-state">
            <img src={EMPTY} alt="" className="w-full h-[360px] object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
            <div className="absolute bottom-0 p-8 text-white max-w-xl">
              <p className="label-caps text-white/70">Tela bianca</p>
              <h2 className="font-display text-4xl mt-2 mb-3">Inizia la tua prima avventura.</h2>
              <p className="mb-5 text-white/80">Dai al viaggio un vibe. Suggeriremo attrazioni, calcoleremo tempi e creeremo il giorno perfetto.</p>
              <Button onClick={() => nav("/trip/new")} className="rounded-full bg-white text-black hover:bg-white/90" data-testid="empty-new-trip-btn">
                <Sparkles size={16} className="mr-2" /> Crea un viaggio
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {trips.map((t, idx) => {
              const isShared = user && t.user_id !== user.user_id;
              return (
                <Link
                  to={`/trip/${t.id}`}
                  key={t.id}
                  className="group block rounded-3xl overflow-hidden bg-card border border-border hover:border-[var(--terracotta)]/50 transition anim-fade-up"
                  style={{ animationDelay: `${idx * 60}ms` }}
                  data-testid={`trip-card-${t.id}`}
                >
                  <div className="relative h-44 overflow-hidden">
                    <img src={t.cover_image || VIBE_COVERS[t.vibe] || VIBE_COVERS.adventure} alt={t.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/0" />
                    <span className="absolute top-3 left-3 label-caps text-white bg-black/30 backdrop-blur px-2 py-1 rounded-full">{t.vibe}</span>
                    {isShared && (
                      <span className="absolute top-3 left-[calc(3rem+var(--vibe-w,40px))] flex items-center gap-1 label-caps text-white bg-[var(--ocean)]/80 backdrop-blur px-2 py-1 rounded-full" data-testid={`trip-shared-${t.id}`}>
                        <Users size={10} /> Condiviso
                      </span>
                    )}
                    {!isShared && (
                      <div className="absolute top-3 right-3 flex gap-1.5 opacity-0 group-hover:opacity-100 transition">
                        <button
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); setToEdit(t); }}
                          className="w-8 h-8 rounded-full bg-black/40 text-white flex items-center justify-center hover:bg-black/60"
                          title="Modifica"
                          data-testid={`trip-edit-${t.id}`}
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); setToDelete(t); }}
                          className="w-8 h-8 rounded-full bg-black/40 text-white flex items-center justify-center hover:bg-destructive"
                          title="Elimina"
                          data-testid={`trip-delete-${t.id}`}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="p-5">
                    <h3 className="font-display text-2xl tracking-tight">{t.title}</h3>
                    <div className="mt-2 flex items-center gap-4 text-sm text-muted-foreground">
                      <span className="flex items-center gap-1"><MapPin size={14} /> {t.destination}</span>
                      {t.start_date && <span className="flex items-center gap-1"><Calendar size={14} /> {formatDate(t.start_date)}</span>}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </main>

      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent data-testid="trip-delete-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-2xl">Eliminare questo viaggio?</AlertDialogTitle>
            <AlertDialogDescription>
              "{toDelete?.title}" e tutte le sue tappe, documenti e dati verranno rimossi. Non puoi annullare questa azione.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annulla</AlertDialogCancel>
            <AlertDialogAction onClick={onDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90" data-testid="trip-delete-confirm">
              Elimina
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <EditTripDialog open={!!toEdit} onClose={() => setToEdit(null)} trip={toEdit} onSaved={load} />
    </div>
  );
}
