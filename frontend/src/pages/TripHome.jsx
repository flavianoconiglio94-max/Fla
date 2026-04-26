import React, { useEffect, useState, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import Navbar from "@/components/Navbar";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Calendar, Compass, Download, MapPin, Sparkles, BookOpen, Users, Pencil } from "lucide-react";
import { formatDateRange } from "@/lib/dates";
import EditTripDialog from "@/components/EditTripDialog";
import ItineraryView from "@/components/ItineraryView";
import MapRecap from "@/components/MapRecap";
import WeatherCard from "@/components/WeatherCard";
import DocumentArchive from "@/components/DocumentArchive";
import ExpenseTab from "@/components/ExpenseTab";
import TripProgress from "@/components/TripProgress";
import CollaboratorsModal from "@/components/CollaboratorsModal";
import BadgesModal from "@/components/BadgesModal";
import { useAuth } from "@/contexts/AuthContext";
import { API } from "@/lib/api";

export default function TripHome() {
  const { id } = useParams();
  const nav = useNavigate();
  const { user } = useAuth();
  const [trip, setTrip] = useState(null);
  const [stops, setStops] = useState([]);
  const [conflicts, setConflicts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [collabOpen, setCollabOpen] = useState(false);
  const [badgesOpen, setBadgesOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [t, s] = await Promise.all([
        api.get(`/trips/${id}`),
        api.get(`/trips/${id}/stops`),
      ]);
      setTrip(t.data);
      setStops(s.data);
      // conflicts (non-blocking)
      api.get(`/trips/${id}/conflicts`).then(r => setConflicts(r.data.conflicts || [])).catch(() => {});
    } catch {
      toast.error("Viaggio non trovato");
      nav("/dashboard");
    } finally {
      setLoading(false);
    }
  }, [id, nav]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const exportPdf = async () => {
    try {
      const r = await api.get(`/trips/${id}/export`, { responseType: "blob" });
      const blob = new Blob([r.data], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${trip.title || "trip"}.pdf`;
      a.target = "_blank";
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 200);
      toast.success("PDF scaricato");
    } catch (e) {
      console.error("PDF export error", e);
      toast.error("Export fallito");
    }
  };

  const exportDiary = async () => {
    try {
      toast.message("Generazione del diario in corso…");
      const r = await api.get(`/trips/${id}/diary`, { responseType: "blob" });
      const blob = new Blob([r.data], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${(trip.title || "trip")}_diario.pdf`;
      a.target = "_blank";
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 200);
      toast.success("Diario pronto — controlla i download");
    } catch (e) {
      console.error("diary error", e);
      toast.error("Generazione diario fallita");
    }
  };

  if (loading || !trip) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="max-w-7xl mx-auto px-6 py-20 flex justify-center">
          <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
        </div>
      </div>
    );
  }

  const days = computeDays(trip, stops);

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      {/* Hero */}
      <div className="relative h-[42vh] min-h-[320px] w-full overflow-hidden bg-muted" data-testid="trip-hero">
        <img src={trip.cover_image} alt="" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} className="absolute inset-0 w-full h-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-black/10" />
        <div className="relative z-10 h-full max-w-7xl mx-auto px-4 sm:px-6 flex flex-col justify-between py-6 text-white">
          <button onClick={() => nav("/dashboard")} className="self-start flex items-center gap-2 text-white/90 hover:text-white label-caps" data-testid="trip-back-btn">
            <ArrowLeft size={14} /> Tutti i viaggi
          </button>
          <div className="flex items-end justify-between gap-4 flex-wrap">
            <div>
              <span className="label-caps text-white/70">{trip.vibe} · {trip.preferred_transport}</span>
              <h1 className="font-display text-5xl sm:text-6xl tracking-tight mt-1">{trip.title}</h1>
              <div className="mt-2 flex flex-wrap gap-4 text-white/85 text-sm">
                <span className="flex items-center gap-1"><MapPin size={14} /> {trip.destination}</span>
                {trip.start_date && <span className="flex items-center gap-1"><Calendar size={14} /> {formatDateRange(trip.start_date, trip.end_date)}</span>}
                <span className="flex items-center gap-1"><Compass size={14} /> {stops.length} tappe</span>
                {user && trip.user_id !== user.user_id && (
                  <span className="flex items-center gap-1 bg-white/20 backdrop-blur px-2 py-0.5 rounded-full text-xs" data-testid="trip-shared-badge">
                    <Users size={12} /> Condiviso con te
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {user && trip.user_id === user.user_id && (
                <Button
                  onClick={() => setEditOpen(true)}
                  className="rounded-full h-10 bg-white/15 backdrop-blur border border-white/30 text-white hover:bg-white/25"
                  data-testid="trip-edit-btn"
                >
                  <Pencil size={14} className="mr-2" /> Modifica
                </Button>
              )}
              <Button
                onClick={() => setCollabOpen(true)}
                className="rounded-full h-10 bg-white/15 backdrop-blur border border-white/30 text-white hover:bg-white/25"
                data-testid="trip-invite-btn"
              >
                <Users size={14} className="mr-2" /> Invita
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 -mt-6 pb-20 relative z-20 min-w-0 overflow-x-hidden" data-testid="trip-home">
        <TripProgress trip={trip} stops={stops} onBadgesClick={() => setBadgesOpen(true)} />
        <Tabs defaultValue="itinerary" className="w-full">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <TabsList className="bg-foreground text-background rounded-full p-1 h-auto flex-wrap gap-1 shadow-md" data-testid="trip-tabs">
              <TabsTrigger value="itinerary" className="rounded-full px-4 sm:px-5 h-9 data-[state=active]:bg-[var(--terracotta)] data-[state=active]:text-white text-background/80 hover:text-background" data-testid="tab-itinerary">Itinerario</TabsTrigger>
              <TabsTrigger value="map" className="rounded-full px-4 sm:px-5 h-9 data-[state=active]:bg-[var(--terracotta)] data-[state=active]:text-white text-background/80 hover:text-background" data-testid="tab-map">Mappa</TabsTrigger>
              <TabsTrigger value="expenses" className="rounded-full px-4 sm:px-5 h-9 data-[state=active]:bg-[var(--terracotta)] data-[state=active]:text-white text-background/80 hover:text-background" data-testid="tab-expenses">Spese</TabsTrigger>
              <TabsTrigger value="weather" className="rounded-full px-4 sm:px-5 h-9 data-[state=active]:bg-[var(--terracotta)] data-[state=active]:text-white text-background/80 hover:text-background" data-testid="tab-weather">Meteo</TabsTrigger>
              <TabsTrigger value="documents" className="rounded-full px-4 sm:px-5 h-9 data-[state=active]:bg-[var(--terracotta)] data-[state=active]:text-white text-background/80 hover:text-background" data-testid="tab-documents">Documenti</TabsTrigger>
            </TabsList>
            <div className="flex gap-2 items-center">
              <Button onClick={exportDiary} variant="outline" className="rounded-full h-10 border-[var(--terracotta)]/40 text-[var(--terracotta)] hover:bg-[var(--terracotta)]/10" data-testid="trip-diary-btn">
                <BookOpen size={14} className="mr-2" /> Diario
              </Button>
              <Button onClick={exportPdf} className="rounded-full h-10 bg-white text-foreground hover:bg-white/95 shadow-lg border border-black/5" data-testid="trip-export-btn">
                <Download size={14} className="mr-2" /> Esporta PDF
              </Button>
            </div>
          </div>

          <TabsContent value="itinerary" className="mt-8">
            <ItineraryView trip={trip} stops={stops} days={days} conflicts={conflicts} reload={loadAll} />
          </TabsContent>
          <TabsContent value="map" className="mt-8">
            <MapRecap trip={trip} stops={stops} />
          </TabsContent>
          <TabsContent value="expenses" className="mt-8">
            <ExpenseTab trip={trip} reloadTrip={loadAll} />
          </TabsContent>
          <TabsContent value="weather" className="mt-8">
            <WeatherCard trip={trip} />
          </TabsContent>
          <TabsContent value="documents" className="mt-8">
            <DocumentArchive trip={trip} stops={stops} reload={loadAll} />
          </TabsContent>
        </Tabs>
      </main>

      <CollaboratorsModal open={collabOpen} onClose={() => setCollabOpen(false)} trip={trip} currentUserId={user?.user_id} />
      <BadgesModal open={badgesOpen} onClose={() => setBadgesOpen(false)} />
      <EditTripDialog open={editOpen} onClose={() => setEditOpen(false)} trip={trip} onSaved={loadAll} />
    </div>
  );
}

function computeDays(trip, stops) {
  const stopDays = Array.from(new Set(stops.map(s => s.day))).sort((a, b) => a - b);
  let nDays = stopDays.length ? stopDays[stopDays.length - 1] : 1;
  if (trip.start_date && trip.end_date) {
    try {
      const s = new Date(trip.start_date);
      const e = new Date(trip.end_date);
      const diff = Math.round((e - s) / (1000 * 60 * 60 * 24)) + 1;
      if (diff > nDays) nDays = diff;
    } catch {}
  }
  return Array.from({ length: Math.max(nDays, 1) }, (_, i) => i + 1);
}
