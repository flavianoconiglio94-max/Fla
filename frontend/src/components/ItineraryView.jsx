import React, { useState, useMemo } from "react";
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { AlertTriangle, ExternalLink, GripVertical, Plus, Sparkles, Trash2, Wand2, MapPin, Clock, Star } from "lucide-react";
import StopDetailDrawer from "@/components/StopDetailDrawer";

const VIBES_BADGES = { adventure: "Adventure", relax: "Relax", budget: "Budget", luxury: "Luxury" };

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
      const r = await api.get("/places/search", { params: { q: `${q} ${trip.destination}`, limit: 6 } });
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
    if (!addingName.trim()) { toast.error("Enter a name"); return; }
    let place = addingPlace;
    // If user typed a place query but didn't pick suggestion, attempt geocode
    if (!place && addingPlaceQ.trim().length >= 3) {
      try {
        const r = await api.get("/places/search", { params: { q: `${addingPlaceQ} ${trip.destination}`, limit: 1 } });
        place = r.data.results?.[0] || null;
      } catch {}
    }
    try {
      await api.post(`/trips/${trip.id}/stops`, {
        trip_id: trip.id,
        day: activeDay,
        time: addingTime || null,
        name: addingName.trim(),
        type: "attraction",
        lat: place?.lat || null,
        lng: place?.lng || null,
        address: place?.display_name || null,
      });
      setAddingName(""); setAddingPlaceQ(""); setAddingPlace(null);
      setAddingTime(""); setAddingSuggestions([]);
      toast.success("Stop added");
      reload();
    } catch { toast.error("Failed to add stop"); }
  };

  const handleDragEnd = async (e) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const oldIdx = dayStops.findIndex(s => s.id === active.id);
    const newIdx = dayStops.findIndex(s => s.id === over.id);
    const newOrder = arrayMove(dayStops, oldIdx, newIdx);
    // optimistic: send reorder
    try {
      await api.post(`/trips/${trip.id}/stops/reorder`, {
        items: newOrder.map((s, idx) => ({ stop_id: s.id, day: activeDay, order: idx })),
      });
      reload();
    } catch { toast.error("Reorder failed"); }
  };

  const optimize = async () => {
    try {
      await api.post(`/trips/${trip.id}/stops/optimize`, null, { params: { day: activeDay } });
      toast.success("Route optimized");
      reload();
    } catch { toast.error("Optimize failed"); }
  };

  const askAi = async () => {
    setLoadingAi(true);
    try {
      const r = await api.post("/ai/next-stop", { trip_id: trip.id, day: activeDay });
      setAiSuggestions(r.data.suggestions || []);
    } catch { toast.error("AI suggestion failed"); }
    finally { setLoadingAi(false); }
  };

  const addAiSuggestion = async (s) => {
    setAddingName(s.name);
    setAddingPlaceQ(s.name);
    // try to geocode directly
    try {
      const r = await api.get("/places/search", { params: { q: `${s.name} ${trip.destination}`, limit: 1 } });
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
      toast.success("Added");
      reload();
    } catch { toast.error("Add failed"); }
  };

  return (
    <div className="grid lg:grid-cols-[220px_1fr] gap-8" data-testid="itinerary-view">
      {/* Days sidebar */}
      <aside className="space-y-2">
        <p className="label-caps mb-3">Days</p>
        {days.map(d => (
          <button
            key={d}
            onClick={() => setActiveDay(d)}
            className={`w-full text-left px-4 py-3 rounded-2xl transition flex items-center justify-between ${activeDay === d ? "bg-foreground text-background" : "bg-card border border-border hover:border-[var(--terracotta)]/50"}`}
            data-testid={`day-tab-${d}`}
          >
            <span className="font-display text-xl">Day {d}</span>
            <span className={`text-xs ${activeDay === d ? "text-background/70" : "text-muted-foreground"}`}>{stops.filter(s => s.day === d).length} stops</span>
          </button>
        ))}
      </aside>

      {/* Day content */}
      <div className="space-y-6 min-w-0">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <p className="label-caps">Day {activeDay}</p>
            <h2 className="font-display text-3xl tracking-tight">Your route</h2>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={optimize} className="rounded-full" data-testid="optimize-route-btn">
              <Wand2 size={14} className="mr-2" /> Optimize
            </Button>
            <Button onClick={askAi} className="rounded-full bg-[var(--ocean)] hover:bg-[#24486B] text-white" disabled={loadingAi} data-testid="ai-next-stop-btn">
              <Sparkles size={14} className="mr-2" /> {loadingAi ? "Thinking..." : "AI suggests"}
            </Button>
          </div>
        </div>

        {dayConflicts.length > 0 && (
          <div className="rounded-2xl border border-amber-400/40 bg-amber-50 dark:bg-amber-950/30 p-4" data-testid="conflicts-panel">
            <div className="flex items-center gap-2 font-medium">
              <AlertTriangle size={16} className="text-amber-600" />
              {dayConflicts.length} timing conflict{dayConflicts.length > 1 ? "s" : ""} on this day
            </div>
            <ul className="mt-2 text-sm text-muted-foreground space-y-1">
              {dayConflicts.map((c, i) => (
                <li key={i}>
                  Travel takes <span className="font-mono">{c.travel_min}m</span> but gap is <span className="font-mono">{c.gap_min}m</span> — need <span className="font-mono">{c.overshoot_min}m</span> more.
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Stops list */}
        <div className="rounded-3xl border border-border bg-card p-2 sm:p-4">
          {dayStops.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground">
              <p>No stops yet for Day {activeDay}.</p>
              <p className="text-sm mt-1">Use the search below or click "AI suggests" to get started.</p>
            </div>
          ) : (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <SortableContext items={dayStops.map(s => s.id)} strategy={verticalListSortingStrategy}>
                {dayStops.map((s, idx) => (
                  <SortableStop
                    key={s.id}
                    stop={s}
                    index={idx}
                    next={dayStops[idx + 1]}
                    transport={trip.preferred_transport}
                    onOpen={() => setSelected(s)}
                  />
                ))}
              </SortableContext>
            </DndContext>
          )}
        </div>

        {/* Add stop */}
        <div className="rounded-3xl border border-dashed border-border bg-card/50 p-4 sm:p-5" data-testid="add-stop-panel">
          <p className="label-caps mb-3">Add a stop to Day {activeDay}</p>
          <div className="grid sm:grid-cols-[120px_1fr_1fr_auto] gap-3 items-start">
            <Input
              type="time"
              value={addingTime}
              onChange={e => setAddingTime(e.target.value)}
              className="h-11 rounded-xl"
              data-testid="add-stop-time"
            />
            <Input
              placeholder="Name (e.g. Lunch with Maria)"
              value={addingName}
              onChange={e => setAddingName(e.target.value)}
              className="h-11 rounded-xl"
              data-testid="add-stop-name"
            />
            <div className="relative">
              <Input
                placeholder="Precise place (Maps location)"
                value={addingPlaceQ}
                onChange={e => searchPlace(e.target.value)}
                className={`h-11 rounded-xl ${addingPlace ? "border-[var(--sage)]" : ""}`}
                data-testid="add-stop-place"
              />
              {addingPlace && (
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[var(--sage)] font-mono">✓ pinned</span>
              )}
              {addingSuggestions.length > 0 && (
                <div className="absolute z-20 left-0 right-0 mt-1 rounded-xl border border-border bg-popover shadow-lg max-h-64 overflow-y-auto">
                  {addingSuggestions.map((p, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => pickPlace(p)}
                      className="block w-full text-left px-4 py-2 text-sm hover:bg-secondary"
                      data-testid={`add-stop-sugg-${i}`}
                    >
                      <div className="font-medium">{p.name}</div>
                      <div className="text-xs text-muted-foreground line-clamp-1">{p.display_name}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <Button onClick={addStop} disabled={!addingName.trim()} className="h-11 rounded-xl bg-foreground text-background" data-testid="add-stop-btn">
              <Plus size={14} className="mr-1" /> Add
            </Button>
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            <span className="font-medium">Name</span> is what you'll see in the itinerary. <span className="font-medium">Place</span> is the precise Google Maps location (optional, but enables routing &amp; map pins).
          </p>
        </div>

        {/* AI suggestions */}
        {aiSuggestions && aiSuggestions.length > 0 && (
          <div className="rounded-3xl border border-border bg-gradient-to-br from-[var(--sand)]/40 to-transparent p-5" data-testid="ai-suggestions-panel">
            <p className="label-caps mb-3">AI suggestions · {VIBES_BADGES[trip.vibe]}</p>
            <div className="grid sm:grid-cols-3 gap-3">
              {aiSuggestions.map((s, i) => (
                <div key={i} className="rounded-2xl bg-background border border-border p-4">
                  <div className="text-xs uppercase tracking-wider text-muted-foreground">{s.type}</div>
                  <div className="font-display text-xl mt-1">{s.name}</div>
                  <p className="text-sm text-muted-foreground mt-1 line-clamp-3">{s.reason}</p>
                  <Button size="sm" onClick={() => addAiSuggestion(s)} className="mt-3 rounded-full bg-[var(--terracotta)] hover:bg-[#C46B4D] text-white" data-testid={`ai-sugg-add-${i}`}>
                    <Plus size={12} className="mr-1" /> Add
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {selected && (
        <StopDetailDrawer stop={selected} onClose={() => setSelected(null)} reload={reload} trip={trip} />
      )}
    </div>
  );
}

function SortableStop({ stop, index, next, transport, onOpen }) {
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

  const gmapsUrl = stop.lat && next?.lat
    ? `https://www.google.com/maps/dir/?api=1&origin=${stop.lat},${stop.lng}&destination=${next.lat},${next.lng}&travelmode=transit`
    : null;

  const pick = travel?.[transport] || travel?.walk;
  const pickLabel = pick ? `${Math.round(pick.duration_sec / 60)} min · ${(pick.distance_m/1000).toFixed(1)} km` : null;

  return (
    <div ref={setNodeRef} style={style} className="group" data-testid={`stop-row-${stop.id}`}>
      <div className="flex items-center gap-3 py-4 px-3 sm:px-4 rounded-2xl hover:bg-secondary/50 transition">
        <button className="drag-handle text-muted-foreground hover:text-foreground" {...attributes} {...listeners} aria-label="Drag" data-testid={`stop-drag-${stop.id}`}>
          <GripVertical size={18} />
        </button>
        <div className="flex-shrink-0 w-10 h-10 rounded-full bg-[var(--terracotta)] text-white flex items-center justify-center font-mono">
          {index + 1}
        </div>
        <button onClick={onOpen} className="flex-1 text-left min-w-0" data-testid={`stop-open-${stop.id}`}>
          <div className="flex items-center gap-2 text-xs text-muted-foreground font-mono">
            {stop.time && (<><Clock size={12} /> {stop.time}</>)}
            <span className="label-caps">{stop.type}</span>
            {stop.rating && (<span className="flex items-center gap-1 text-amber-600"><Star size={12} className="fill-current" /> {stop.rating.toFixed(1)}</span>)}
          </div>
          <div className="font-display text-lg sm:text-xl truncate">{stop.name}</div>
          {stop.address && <div className="text-xs text-muted-foreground truncate flex items-center gap-1"><MapPin size={10} /> {stop.address}</div>}
        </button>
      </div>
      {next && (
        <div className="ml-12 pl-4 border-l-2 border-dashed border-border py-2 text-xs text-muted-foreground flex flex-wrap gap-3 items-center">
          <span className="font-mono">↓ {pickLabel || "—"} by {transport}</span>
          {travel && (
            <div className="flex gap-2 flex-wrap">
              {["walk","bike","car","moto"].map(m => travel[m] && (
                <span key={m} className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-secondary">
                  {m[0].toUpperCase()+m.slice(1)}: {Math.round(travel[m].duration_sec/60)}m
                </span>
              ))}
            </div>
          )}
          {gmapsUrl && (
            <a href={gmapsUrl} target="_blank" rel="noreferrer" className="ml-auto flex items-center gap-1 text-[var(--ocean)] hover:underline" data-testid={`stop-gmaps-${stop.id}`}>
              Transit <ExternalLink size={10} />
            </a>
          )}
        </div>
      )}
    </div>
  );
}
