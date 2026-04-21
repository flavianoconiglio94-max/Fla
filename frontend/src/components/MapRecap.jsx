import React, { useMemo } from "react";
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from "react-leaflet";
import L from "leaflet";
import { Button } from "@/components/ui/button";
import { ExternalLink } from "lucide-react";

// Custom marker icon factory
function makeIcon(n) {
  const html = `<div class="stp-marker"><span>${n}</span></div>`;
  return L.divIcon({ html, className: "", iconSize: [28, 28], iconAnchor: [14, 28] });
}

function FitBounds({ points }) {
  const map = useMap();
  React.useEffect(() => {
    if (points.length === 0) return;
    const bounds = L.latLngBounds(points.map(p => [p.lat, p.lng]));
    map.fitBounds(bounds, { padding: [40, 40] });
  }, [points, map]);
  return null;
}

export default function MapRecap({ trip, stops }) {
  const geo = useMemo(() => stops.filter(s => s.lat && s.lng).sort((a, b) => a.day - b.day || a.order - b.order), [stops]);
  const center = useMemo(() => {
    if (geo.length > 0) return [geo[0].lat, geo[0].lng];
    if (trip.destination_lat && trip.destination_lng) return [trip.destination_lat, trip.destination_lng];
    return [41.9028, 12.4964]; // Rome fallback
  }, [geo, trip]);

  return (
    <div className="grid lg:grid-cols-[1fr_340px] gap-6" data-testid="map-recap">
      <div className="relative rounded-3xl overflow-hidden border border-border" style={{ minHeight: 520 }}>
        <MapContainer center={center} zoom={13} style={{ width: "100%", height: "100%", minHeight: 520 }} scrollWheelZoom>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          {geo.map((s, i) => (
            <Marker key={s.id} position={[s.lat, s.lng]} icon={makeIcon(i + 1)}>
              <Popup>
                <div className="font-medium">{s.name}</div>
                <div className="text-xs text-muted-foreground">Giorno {s.day} · {s.time || "--:--"}</div>
                <div className="text-xs">{s.type}</div>
              </Popup>
            </Marker>
          ))}
          {geo.length > 1 && (
            <Polyline positions={geo.map(s => [s.lat, s.lng])} color="#D87A5B" weight={3} opacity={0.7} dashArray="4 8" />
          )}
          <FitBounds points={geo} />
        </MapContainer>

        {geo.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center bg-background/70 backdrop-blur pointer-events-none">
            <div className="text-center p-8">
              <p className="label-caps mb-2">Nessuna tappa geolocalizzata</p>
              <p className="text-muted-foreground">Aggiungi tappe con posizione per vederle sulla mappa.</p>
            </div>
          </div>
        )}
      </div>

      {/* Side list */}
      <aside className="space-y-3" data-testid="map-side-list">
        <p className="label-caps">Percorso · {geo.length} pin</p>
        <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
          {geo.map((s, i) => {
            const url = s.place_id
              ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.name || "")}&query_place_id=${s.place_id}`
              : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.address || s.name || "")}`;
            return (
              <div key={s.id} className="flex items-start gap-3 p-3 rounded-2xl bg-card border border-border">
                <div className="w-8 h-8 rounded-full bg-[var(--terracotta)] text-white flex items-center justify-center font-mono text-xs flex-shrink-0">
                  {i + 1}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-xs text-muted-foreground">Giorno {s.day} · {s.time || "—"}</div>
                  <div className="font-display text-base truncate">{s.name}</div>
                </div>
                <a href={url} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-[var(--ocean)]" data-testid={`map-gmaps-${s.id}`}>
                  <ExternalLink size={14} />
                </a>
              </div>
            );
          })}
        </div>
      </aside>
    </div>
  );
}
