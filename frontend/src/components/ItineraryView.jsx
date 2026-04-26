import React, { useState, useMemo } from "react";
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { api, API } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Slider } from "@/components/ui/slider";
import { AlertTriangle, ExternalLink, GripVertical, Plus, Sparkles, Trash2, Wand2, MapPin, Clock, Star, Check, Hourglass } from "lucide-react";
import StopDetailDrawer from "@/components/StopDetailDrawer";
import ContextualSuggest from "@/components/ContextualSuggest";

const VIBES_BADGES = { adventure: "Avventura", relax: "Relax", budget: "Low Budget", luxury: "Lusso" };

/** Map Google Place primaryType → our enum type */
function inferType(category) {
  if (!category) return "attraction";
  const c = String(category).toLowerCase();
  if (c.includes("restaurant") || c.includes("food") || c.includes("cafe") || c.includes("bakery") || c.includes("meal")) return "restaurant";
  if (c.includes("bar") || c.includes("pub") || c.includes("night")) return "bar";
  if (c.includes("lodging") || c.includes("hotel") || c.includes("hostel") || c.includes("motel") || c.includes("inn")) return "hotel";
  if (c.includes("transit") || c.includes("airport") || c.includes("station") || c.includes("bus") || c.includes("train")) return "transport";
  return "attraction";
}

export default function ItineraryView({ trip, stops, days, conflicts, reload }) {
  const [activeDay, setActiveDay] = useState(days[0] || 1);
  const [addingName, setAddingName] = useState("");
  const [addingPlaceQ, setAddingPlaceQ] = useState("");
  const [addingPlace, setAddingPlace] = useState(null); // picked place {name, lat, lng, display_name}
  const [addingTime, setAddingTime] = useState("");
  const [addingSuggestions, setAddingSuggestions] = useState([]);
  const [selected, setSelected] = useState(null);
  const [aiSuggestions, setAiSuggestions] = useState(null);
  const [loadingAi, setLoadingAi] = useState(false);
  const [suggestFor, setSuggestFor] = useState(null); // stop id for inline contextual suggest
  const [bufferMin, setBufferMin] = useState(() => {
    const saved = typeof window !== "undefined" ? localStorage.getItem("voyager_buffer_min") : null;
    return saved ? parseInt(saved, 10) : 5;
  });

  React.useEffect(() => {
    try { localStorage.setItem("voyager_buffer_min", String(bufferMin)); } catch {}
  }, [bufferMin]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const dayStops = useMemo(() => stops.filter(s => s.day === activeDay).sort((a, b) => a.order - b.order), [stops, activeDay]);
  const dayConflicts = useMemo(() => conflicts.filter(c => c.day === activeDay), [conflicts, activeDay]);

  const searchPlace = async (q) => {
    setAddingPlaceQ(q);
    setAddingPlace(null);
    if (q.length < 3) { setAddingSuggestions([]); return; }
    try {
      const params = { q, limit: 8 };
      if (trip.destination_lat) { params.lat = trip.destination_lat; params.lng = trip.destination_lng; }
      const r = await api.get("/places/search", { params });
      setAddingSuggestions(r.data.results || []);
    } catch {}
  };

  const pickPlace = (p) => {
    setAddingPlace(p);
    setAddingPlaceQ(p.name);
    setAddingSuggestions([]);
    if (!addingName) setAddingName(p.name);
  };

  const addStop = async () => {
    if (!addingName.trim()) { toast.error("Inserisci un nome"); return; }
    let place = addingPlace;
    if (!place && addingPlaceQ.trim().length >= 3) {
      try {
        const params = { q: addingPlaceQ, limit: 1 };
        if (trip.destination_lat) { params.lat = trip.destination_lat; params.lng = trip.destination_lng; }
        const r = await api.get("/places/search", { params });
        place = r.data.results?.[0] || null;
      } catch {}
    }
    try {
      // If we have place_id, fetch photo from Google via our proxy
      let photo_url = null;
      if (place?.photo_ref) {
        photo_url = `${API}/places/photo?ref=${encodeURIComponent(place.photo_ref)}&maxwidth=800`;
      }
      await api.post(`/trips/${trip.id}/stops`, {
        trip_id: trip.id,
        day: activeDay,
        time: addingTime || null,
        name: addingName.trim(),
        type: inferType(place?.category),
        lat: place?.lat || null,
        lng: place?.lng || null,
        address: place?.address || null,
        place_id: place?.place_id || null,
        rating: place?.rating || null,
        photo_url,
      });
      setAddingName(""); setAddingPlaceQ(""); setAddingPlace(null);
      setAddingTime(""); setAddingSuggestions([]);
      toast.success("Tappa aggiunta");
      reload();
    } catch { toast.error("Impossibile aggiungere"); }
  };

  const toggleCheckin = async (stop) => {
    try {
      if (stop.checked_in) {
        await api.post(`/stops/${stop.id}/uncheckin`);
        toast.success("Check-in annullato");
      } else {
        // geolocation (non-blocking)
        let coords = {};
        try {
          const pos = await new Promise((res, rej) => navigator.geolocation?.getCurrentPosition(res, rej, { timeout: 4000 }));
          coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        } catch {}
        const r = await api.post(`/stops/${stop.id}/checkin`, coords);
        toast.success("Check-in effettuato");
        const nb = r.data?.new_badges || [];
        nb.forEach(b => toast.success(`Trofeo sbloccato: ${b.name}`, { description: b.description }));
        setSuggestFor(stop.id);
      }
      reload();
    } catch { toast.error("Errore check-in"); }
  };

  const handleDragEnd = async (e) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const oldIdx = dayStops.findIndex(s => s.id === active.id);
    const newIdx = dayStops.findIndex(s => s.id === over.id);
    const newOrder = arrayMove(dayStops, oldIdx, newIdx);
    try {
      await api.post(`/trips/${trip.id}/stops/reorder`, {
        items: newOrder.map((s, idx) => ({ stop_id: s.id, day: activeDay, order: idx })),
      });
      // Ripple effect: recalculate times based on duration + Google travel time + buffer
      await api.post(`/trips/${trip.id}/stops/recalc-times`, null, { params: { buffer_min: bufferMin } });
      toast.success("Orari aggiornati");
      reload();
    } catch { toast.error("Riordinamento fallito"); }
  };

  const optimize = async () => {
    try {
      await api.post(`/trips/${trip.id}/stops/optimize`, null, { params: { day: activeDay } });
      await api.post(`/trips/${trip.id}/stops/recalc-times`, null, { params: { buffer_min: bufferMin } });
      toast.success("Percorso ottimizzato");
      reload();
    } catch { toast.error("Ottimizzazione fallita"); }
  };

  const askAi = async () => {
    setLoadingAi(true);
    try {
      const r = await api.post("/ai/next-stop", { trip_id: trip.id, day: activeDay });
      setAiSuggestions(r.data.suggestions || []);
    } catch { toast.error("Suggerimento AI fallito"); }
    finally { setLoadingAi(false); }
  };

  const addAiSuggestion = async (s) => {
    setAddingName(s.name);
    setAddingPlaceQ(s.name);
    // try to geocode directly
    try {
      const params = { q: s.name, limit: 1 };
      if (trip.destination_lat) { params.lat = trip.destination_lat; params.lng = trip.destination_lng; }
      const r = await api.get("/places/search", { params });
      const place = r.data.results?.[0];
      await api.post(`/trips/${trip.id}/stops`, {
        trip_id: trip.id,
        day: activeDay,
        name: s.name,
        type: s.type || "attraction",
        lat: place?.lat || null,
        lng: place?.lng || null,
        address: place?.display_name || null,
        notes: s.reason || null,
      });
      toast.success("Aggiunto");
      reload();
    } catch { toast.error("Impossibile aggiungere"); }
  };

  return (
    <div className="space-y-3 min-w-0 max-w-full" data-testid="itinerary-view">
      {days.map(d => {
        const isActive = activeDay === d;
        const dStops = stops.filter(x => x.day === d).sort((a, b) => a.order - b.order);
        const dConflicts = conflicts.filter(c => c.day === d);
        return (
          <section key={d} className="rounded-3xl border border-border bg-card overflow-hidden">
            <button
              onClick={() => setActiveDay(isActive ? null : d)}
              className={`w-full flex items-center justify-between gap-3 px-4 sm:px-5 py-4 text-left transition ${isActive ? "bg-foreground text-background" : "hover:bg-secondary/40"}`}
              data-testid={`day-tab-${d}`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className={`font-display text-2xl sm:text-3xl tracking-tight`}>Giorno {d}</span>
                {dConflicts.length > 0 && (
                  <span className="hidden sm:inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300">
                    <AlertTriangle size={11} /> {dConflicts.length} conflitto{dConflicts.length > 1 ? "i" : ""}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3 flex-shrink-0">
                <span className={`text-xs font-mono ${isActive ? "text-background/70" : "text-muted-foreground"}`}>{dStops.length} tappe</span>
                <span className={`transition-transform ${isActive ? "rotate-180" : ""}`}>▾</span>
              </div>
            </button>

            {isActive && (
              <div className="px-3 sm:px-5 pb-5 pt-2 space-y-5 min-w-0">
                {/* Controls */}
                <div className="flex items-center justify-between flex-wrap gap-3">
                  <p className="label-caps">Il tuo percorso</p>
                  <div className="flex gap-2 flex-wrap items-center">
                    <div className="hidden md:flex items-center gap-3 px-4 h-10 rounded-full bg-secondary/60 border border-border" data-testid="buffer-control">
                      <span className="label-caps text-[10px]">Margine</span>
                      <div className="w-28">
                        <Slider
                          value={[bufferMin]}
                          onValueChange={(v) => setBufferMin(v[0])}
                          min={0}
                          max={10}
                          step={1}
                          data-testid="buffer-slider"
                        />
                      </div>
                      <span className="font-mono text-xs w-10 text-right" data-testid="buffer-value">{bufferMin}m</span>
                    </div>
                    <Button variant="outline" onClick={optimize} className="rounded-full" data-testid="optimize-route-btn">
                      <Wand2 size={14} className="mr-2" /> Ottimizza
                    </Button>
                    <Button onClick={askAi} className="rounded-full bg-[var(--ocean)] hover:bg-[#24486B] text-white" disabled={loadingAi} data-testid="ai-next-stop-btn">
                      <Sparkles size={14} className="mr-2" /> {loadingAi ? "Sto pensando..." : "AI suggerisce"}
                    </Button>
                  </div>
                </div>

                {dConflicts.length > 0 && (
                  <div className="rounded-2xl border border-amber-400/40 bg-amber-50 dark:bg-amber-950/30 p-4" data-testid="conflicts-panel">
                    <div className="flex items-center gap-2 font-medium">
                      <AlertTriangle size={16} className="text-amber-600" />
                      {dConflicts.length} conflitto orario{dConflicts.length > 1 ? "i" : ""} in questo giorno
                    </div>
                    <ul className="mt-2 text-sm text-muted-foreground space-y-1">
                      {dConflicts.map((c, i) => (
                        <li key={i}>
                          Il viaggio richiede <span className="font-mono">{c.travel_min}m</span> ma l'intervallo è <span className="font-mono">{c.gap_min}m</span> — servono <span className="font-mono">{c.overshoot_min}m</span> in più.
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Stops list */}
                <div className="rounded-2xl border border-border bg-background/60 p-2 sm:p-3 min-w-0">
                  {dStops.length === 0 ? (
                    <div className="py-10 text-center text-muted-foreground">
                      <p>Nessuna tappa ancora per il Giorno {d}.</p>
                      <p className="text-sm mt-1">Usa la ricerca qui sotto o clicca "AI suggerisce" per iniziare.</p>
                    </div>
                  ) : (
                    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                      <SortableContext items={dStops.map(s => s.id)} strategy={verticalListSortingStrategy}>
                        {dStops.map((s, idx) => (
                          <React.Fragment key={s.id}>
                            <SortableStop
                              stop={s}
                              index={idx}
                              next={dStops[idx + 1]}
                              transport={trip.preferred_transport}
                              trip={trip}
                              onOpen={() => setSelected(s)}
                              onToggleCheckin={() => toggleCheckin(s)}
                              onToggleSuggest={() => setSuggestFor(suggestFor === s.id ? null : s.id)}
                              suggestOpen={suggestFor === s.id}
                            />
                            {suggestFor === s.id && s.checked_in && (
                              <div className="ml-12 my-3" data-testid={`suggest-inline-${s.id}`}>
                                <ContextualSuggest
                                  trip={trip}
                                  nearStopId={s.id}
                                  day={d}
                                  onAdded={() => { setSuggestFor(null); reload(); }}
                                  onClose={() => setSuggestFor(null)}
                                />
                              </div>
                            )}
                          </React.Fragment>
                        ))}
                      </SortableContext>
                    </DndContext>
                  )}
                </div>

                {/* Add stop */}
                <div className="rounded-2xl border border-dashed border-border bg-card/50 p-4 sm:p-5 min-w-0" data-testid="add-stop-panel">
                  <p className="label-caps mb-3">Aggiungi una tappa al Giorno {d}</p>
                  <div className="grid sm:grid-cols-[120px_1fr_1fr_auto] gap-3 items-start min-w-0">
                    <Input
                      type="time"
                      step="300"
                      value={addingTime}
                      onChange={e => setAddingTime(e.target.value)}
                      className="h-11 rounded-xl"
                      data-testid="add-stop-time"
                    />
                    <Input
                      placeholder="Nome (es. Pranzo con Maria)"
                      value={addingName}
                      onChange={e => setAddingName(e.target.value)}
                      className="h-11 rounded-xl min-w-0"
                      data-testid="add-stop-name"
                    />
                    <div className="relative min-w-0">
                      <Input
                        placeholder="Posizione esatta (ristoranti, hotel, attrazioni…)"
                        value={addingPlaceQ}
                        onChange={e => searchPlace(e.target.value)}
                        className={`h-11 rounded-xl ${addingPlace ? "border-[var(--sage)]" : ""}`}
                        data-testid="add-stop-place"
                      />
                      {addingPlace && (
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[var(--sage)] font-mono">✓ fissato</span>
                      )}
                      {addingSuggestions.length > 0 && (
                        <div className="absolute z-20 left-0 right-0 mt-1 rounded-xl border border-border bg-popover shadow-lg max-h-80 overflow-y-auto">
                          {addingSuggestions.map((p, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => pickPlace(p)}
                              className="block w-full text-left px-4 py-2.5 text-sm hover:bg-secondary border-b border-border last:border-0"
                              data-testid={`add-stop-sugg-${i}`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-medium truncate">{p.name}</span>
                                {p.type && <span className="text-[10px] uppercase tracking-wider text-[var(--terracotta)] bg-[var(--terracotta)]/10 px-1.5 py-0.5 rounded whitespace-nowrap">{p.type}</span>}
                                {p.rating && (
                                  <span className="ml-auto flex items-center gap-0.5 text-xs text-amber-600 whitespace-nowrap">
                                    <span className="fill-current">★</span> {p.rating.toFixed(1)}
                                    {p.user_ratings_total && <span className="text-muted-foreground">({p.user_ratings_total > 999 ? `${Math.round(p.user_ratings_total/1000)}k` : p.user_ratings_total})</span>}
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-muted-foreground line-clamp-1 mt-0.5">{p.display_name}</div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <Button onClick={addStop} disabled={!addingName.trim()} className="h-11 rounded-xl bg-foreground text-background" data-testid="add-stop-btn">
                      <Plus size={14} className="mr-1" /> Aggiungi
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground mt-2">
                    <span className="font-medium">Nome</span> è ciò che vedrai nell'itinerario. <span className="font-medium">Posizione</span> cerca ristoranti, hotel, attrazioni e indirizzi (abilita routing e pin mappa).
                  </p>
                </div>

                {/* AI suggestions */}
                {aiSuggestions && aiSuggestions.length > 0 && (
                  <div className="rounded-2xl border border-border bg-gradient-to-br from-[var(--sand)]/40 to-transparent p-5" data-testid="ai-suggestions-panel">
                    <p className="label-caps mb-3">Suggerimenti AI · {VIBES_BADGES[trip.vibe]}</p>
                    <div className="grid sm:grid-cols-3 gap-3">
                      {aiSuggestions.map((s, i) => (
                        <div key={i} className="rounded-2xl bg-background border border-border p-4 min-w-0">
                          <div className="text-xs uppercase tracking-wider text-muted-foreground">{s.type}</div>
                          <div className="font-display text-xl mt-1 break-words">{s.name}</div>
                          <p className="text-sm text-muted-foreground mt-1 line-clamp-3">{s.reason}</p>
                          <Button size="sm" onClick={() => addAiSuggestion(s)} className="mt-3 rounded-full bg-[var(--terracotta)] hover:bg-[#C46B4D] text-white" data-testid={`ai-sugg-add-${i}`}>
                            <Plus size={12} className="mr-1" /> Aggiungi
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        );
      })}

      {selected && (
        <StopDetailDrawer stop={selected} onClose={() => setSelected(null)} reload={reload} trip={trip} />
      )}
    </div>
  );
}

function SortableStop({ stop, index, next, transport, trip, onOpen, onToggleCheckin, onToggleSuggest, suggestOpen }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: stop.id });
  const [travel, setTravel] = React.useState(null);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.6 : 1,
  };

  React.useEffect(() => {
    if (!next || !stop.lat || !next.lat) { setTravel(null); return; }
    (async () => {
      try {
        const r = await api.post("/routing/times", {
          from_lat: stop.lat, from_lng: stop.lng,
          to_lat: next.lat, to_lng: next.lng,
        });
        setTravel(r.data);
      } catch {}
    })();
  }, [stop.id, next?.id]);

  const gmapsUrl = stop.place_id
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(stop.name || "")}&query_place_id=${stop.place_id}`
    : stop.address
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(stop.address)}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent((stop.name || "") + " " + (trip?.destination || ""))}`;

  const travelToNext = stop.lat && next?.lat
    ? `https://www.google.com/maps/dir/?api=1&origin=${stop.lat},${stop.lng}&destination=${next.lat},${next.lng}`
    : null;

  const pick = travel?.[transport] || travel?.walk;
  const pickLabel = pick ? `${Math.round(pick.duration_sec / 60)} min · ${(pick.distance_m/1000).toFixed(1)} km` : null;

  return (
    <div ref={setNodeRef} style={style} className="group" data-testid={`stop-row-${stop.id}`}>
      <div className={`flex items-center gap-3 py-4 px-3 sm:px-4 rounded-2xl transition ${stop.checked_in ? "bg-[var(--sage)]/10" : "hover:bg-secondary/50"}`}>
        <button className="drag-handle text-muted-foreground hover:text-foreground" {...attributes} {...listeners} aria-label="Drag" data-testid={`stop-drag-${stop.id}`}>
          <GripVertical size={18} />
        </button>
        <button
          onClick={(e) => { e.stopPropagation(); onToggleCheckin(); }}
          className={`flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center font-mono transition ${stop.checked_in ? "bg-[var(--sage)] text-white" : "bg-[var(--terracotta)] text-white hover:bg-[#C46B4D]"}`}
          title={stop.checked_in ? "Check-in effettuato · clicca per annullare" : "Fai check-in"}
          data-testid={`stop-checkin-${stop.id}`}
        >
          {stop.checked_in ? <Check size={16} /> : index + 1}
        </button>
        <button onClick={onOpen} className="flex-1 text-left min-w-0" data-testid={`stop-open-${stop.id}`}>
          <div className="flex items-center gap-2 text-xs text-muted-foreground font-mono flex-wrap">
            {stop.time && (<span className="flex items-center gap-1"><Clock size={12} /> {stop.time}</span>)}
            {stop.duration_min ? (<span className="flex items-center gap-1"><Hourglass size={11} /> {stop.duration_min}m</span>) : null}
            <span className="label-caps">{stop.type}</span>
            {stop.rating && (<span className="flex items-center gap-1 text-amber-600"><Star size={12} className="fill-current" /> {stop.rating.toFixed(1)}</span>)}
            {stop.checked_in && <span className="text-[var(--sage)] font-semibold uppercase tracking-wider">✓ Visitata</span>}
          </div>
          <div className="font-display text-lg sm:text-xl truncate">{stop.name}</div>
          {stop.address && <div className="text-xs text-muted-foreground truncate flex items-center gap-1"><MapPin size={10} /> {stop.address}</div>}
        </button>
        {!stop.checked_in && (
          <button
            onClick={(e) => { e.stopPropagation(); onToggleCheckin(); }}
            className="hidden sm:flex items-center gap-1 text-xs px-3 h-8 rounded-full bg-[var(--sage)] text-white hover:bg-[#5F7261] transition"
            title="Segna come completata"
            data-testid={`stop-complete-btn-${stop.id}`}
          >
            <Check size={12} /> Completa
          </button>
        )}
        {stop.checked_in && (
          <button
            onClick={(e) => { e.stopPropagation(); onToggleSuggest(); }}
            className={`hidden sm:flex items-center gap-1 text-xs px-3 h-8 rounded-full border transition ${suggestOpen ? "bg-[var(--terracotta)] text-white border-[var(--terracotta)]" : "bg-background border-border hover:border-[var(--terracotta)]/60 text-muted-foreground hover:text-foreground"}`}
            data-testid={`stop-suggest-btn-${stop.id}`}
          >
            <Sparkles size={11} /> {suggestOpen ? "Chiudi" : "Cosa fare ora?"}
          </button>
        )}
      </div>
      {next && (
        <div className="ml-12 pl-4 border-l-2 border-dashed border-border py-2 text-xs text-muted-foreground flex flex-wrap gap-3 items-center">
          <span className="font-mono">↓ {pickLabel || "—"} in {transport === "walk" ? "piedi" : transport === "bike" ? "bici" : transport === "car" ? "auto" : transport === "moto" ? "moto" : transport === "transit" ? "mezzi" : transport}</span>
          {travel && (
            <div className="flex gap-2 flex-wrap">
              {["walk","bike","car","transit"].map(m => travel[m]?.duration_sec && (
                <span key={m} className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-secondary">
                  {m === "walk" ? "Piedi" : m === "bike" ? "Bici" : m === "car" ? "Auto" : "Mezzi"}: {Math.round(travel[m].duration_sec/60)}m
                </span>
              ))}
            </div>
          )}
          {travelToNext && (
            <a href={travelToNext} target="_blank" rel="noreferrer" className="ml-auto flex items-center gap-1 text-[var(--ocean)] hover:underline" data-testid={`stop-gmaps-${stop.id}`}>
              Apri in Google Maps <ExternalLink size={10} />
            </a>
          )}
        </div>
      )}
    </div>
  );
}
