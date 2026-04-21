import React, { useState } from "react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Sparkles, Plus, Star, X } from "lucide-react";

const TYPES = [
  { id: "restaurant", label: "Dove mangiare" },
  { id: "attraction", label: "Cosa vedere" },
  { id: "viewpoint", label: "Punto panoramico" },
  { id: "cafe", label: "Pausa caffè" },
];
const PRICES = [
  { id: "1", label: "$" }, { id: "2", label: "$$" }, { id: "3", label: "$$$" }, { id: "4", label: "$$$$" },
];

export default function ContextualSuggest({ trip, nearStopId, day, onAdded, onClose }) {
  const [filters, setFilters] = useState({ type: "restaurant", price: "2", minRating: "4", radius: "1500" });
  const [suggestions, setSuggestions] = useState([]);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const typeMap = { restaurant: ["restaurant"], attraction: ["tourist attraction"], viewpoint: ["scenic viewpoint"], cafe: ["cafe"] };
      const r = await api.post("/ai/suggestions", {
        trip_id: trip.id,
        day,
        near_stop_id: nearStopId,
        types: typeMap[filters.type] || [filters.type],
        price_levels: filters.price ? [parseInt(filters.price)] : null,
        min_rating: filters.minRating ? parseFloat(filters.minRating) : null,
        max_radius_m: parseInt(filters.radius),
      });
      setSuggestions(r.data.suggestions || []);
    } catch { toast.error("Errore nel recuperare suggerimenti"); }
    finally { setLoading(false); }
  };

  const addStop = async (s) => {
    try {
      await api.post(`/trips/${trip.id}/stops`, {
        trip_id: trip.id,
        day,
        name: s.name,
        type: s.type || filters.type,
        lat: s.lat, lng: s.lng,
        address: s.address,
        place_id: s.place_id,
        rating: s.rating,
        price_level: s.price_level,
      });
      toast.success("Tappa aggiunta");
      onAdded && onAdded();
    } catch { toast.error("Errore"); }
  };

  return (
    <div className="rounded-3xl border border-[var(--terracotta)]/30 bg-gradient-to-br from-[var(--sand)]/30 to-transparent p-5 relative" data-testid="contextual-suggest">
      <button onClick={onClose} className="absolute top-4 right-4 text-muted-foreground hover:text-foreground" data-testid="suggest-close"><X size={16} /></button>
      <p className="label-caps mb-1">Cosa fare ora?</p>
      <h3 className="font-display text-2xl tracking-tight mb-3">Suggerimenti nelle vicinanze</h3>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
        <Select value={filters.type} onValueChange={v => setFilters({ ...filters, type: v })}>
          <SelectTrigger className="h-10 rounded-xl" data-testid="sugg-type"><SelectValue /></SelectTrigger>
          <SelectContent>{TYPES.map(t => <SelectItem key={t.id} value={t.id}>{t.label}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={filters.price} onValueChange={v => setFilters({ ...filters, price: v })}>
          <SelectTrigger className="h-10 rounded-xl" data-testid="sugg-price"><SelectValue /></SelectTrigger>
          <SelectContent>{PRICES.map(p => <SelectItem key={p.id} value={p.id}>{p.label}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={filters.minRating} onValueChange={v => setFilters({ ...filters, minRating: v })}>
          <SelectTrigger className="h-10 rounded-xl" data-testid="sugg-rating"><SelectValue placeholder="★ min" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="3">★ 3+</SelectItem><SelectItem value="4">★ 4+</SelectItem><SelectItem value="4.5">★ 4.5+</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filters.radius} onValueChange={v => setFilters({ ...filters, radius: v })}>
          <SelectTrigger className="h-10 rounded-xl" data-testid="sugg-radius"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="500">500m a piedi</SelectItem>
            <SelectItem value="1500">1.5km</SelectItem>
            <SelectItem value="3000">3km</SelectItem>
            <SelectItem value="10000">10km in auto</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <Button onClick={load} disabled={loading} className="rounded-full bg-[var(--terracotta)] hover:bg-[#C46B4D] text-white h-10 mb-4" data-testid="sugg-search-btn">
        <Sparkles size={14} className="mr-2" /> {loading ? "Cerco…" : "Trova suggerimenti"}
      </Button>
      {suggestions.length > 0 && (
        <div className="grid sm:grid-cols-3 gap-3" data-testid="sugg-results">
          {suggestions.slice(0, 6).map((s, i) => (
            <div key={s.place_id || i} className="rounded-2xl bg-background border border-border p-4 flex flex-col">
              <div className="text-xs uppercase tracking-wider text-muted-foreground mb-1">
                {(s.type || "").replace(/_/g, " ")}
              </div>
              <div className="font-display text-lg leading-tight">{s.name}</div>
              <div className="flex items-center gap-2 mt-1 text-xs">
                {s.rating && <span className="flex items-center gap-1 text-amber-600"><Star size={10} className="fill-current" />{s.rating.toFixed(1)}</span>}
                {s.price_level && <span className="text-muted-foreground">{"$".repeat(s.price_level)}</span>}
                {s.distance_m != null && <span className="text-muted-foreground">· {s.distance_m < 1000 ? `${s.distance_m}m` : `${(s.distance_m/1000).toFixed(1)}km`}</span>}
              </div>
              <p className="text-xs text-muted-foreground mt-2 line-clamp-2 flex-1">{s.reason}</p>
              <Button size="sm" onClick={() => addStop(s)} className="mt-3 rounded-full bg-foreground text-background self-start" data-testid={`sugg-add-${i}`}>
                <Plus size={12} className="mr-1" /> Aggiungi
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
