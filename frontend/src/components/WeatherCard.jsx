import React, { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, Sun, Wind, Droplets, Sunrise, Sunset } from "lucide-react";

const ICONS = {
  clear: Sun, mainly_clear: Sun,
  partly_cloudy: Cloud, overcast: Cloud, fog: CloudFog,
  drizzle: CloudDrizzle, rain: CloudRain,
  snow: CloudSnow, thunder: CloudLightning,
};

const LABEL = {
  clear: "Sereno", mainly_clear: "Per lo più sereno",
  partly_cloudy: "Parzialmente nuvoloso", overcast: "Coperto",
  fog: "Nebbia", drizzle: "Pioviggine", rain: "Pioggia",
  snow: "Neve", thunder: "Temporali",
};

const DAYNAMES = ["Dom","Lun","Mar","Mer","Gio","Ven","Sab"];

export default function WeatherCard({ trip }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => { load(); }, [trip.id]);

  const load = async () => {
    let lat = trip.destination_lat;
    let lng = trip.destination_lng;
    // Fallback: geocode destination if missing coords
    if ((!lat || !lng) && trip.destination) {
      try {
        const r = await api.get("/places/search", { params: { q: trip.destination, limit: 1 } });
        const p = r.data.results?.[0];
        if (p) { lat = p.lat; lng = p.lng; }
      } catch {}
    }
    if (!lat || !lng) { setLoading(false); return; }
    try {
      const r = await api.get("/weather", {
        params: {
          lat, lng,
          start_date: trip.start_date,
          end_date: trip.end_date,
        },
      });
      setData(r.data);
    } catch {}
    setLoading(false);
  };

  if (loading) {
    return <div className="h-96 rounded-3xl bg-muted animate-pulse" />;
  }

  if (!data) {
    return (
      <div className="rounded-3xl border border-border bg-card p-8 text-center" data-testid="weather-empty">
        <p className="label-caps mb-2">Meteo non disponibile</p>
        <p className="text-muted-foreground">Aggiungi una destinazione geolocalizzata per vedere le previsioni.</p>
      </div>
    );
  }

  const condition = data.condition || "clear";
  const Icon = ICONS[condition] || Sun;
  const current = data.current || {};
  const daily = data.daily || {};
  const hourly = data.hourly || {};
  const historical = data.historical?.daily;

  // Next 24 hours slice
  const hoursNow = new Date().getHours();
  const hourlySlice = (hourly.time || []).map((t, i) => ({
    t, temp: hourly.temperature_2m?.[i], code: hourly.weather_code?.[i],
  })).slice(hoursNow, hoursNow + 24);

  return (
    <div className="space-y-6" data-testid="weather-card">
      {/* Main Apple-style card */}
      <div className={`wg-${condition} rounded-[28px] p-8 relative overflow-hidden`}>
        <div className="absolute inset-0 grain pointer-events-none" />
        <div className="relative z-10">
          <div className="flex items-start justify-between">
            <div>
              <p className="label-caps opacity-80">{trip.destination}</p>
              <div className="font-display text-7xl tracking-tight leading-none mt-2">
                {Math.round(current.temperature_2m ?? 0)}°
              </div>
              <p className="mt-2 text-lg opacity-90">{LABEL[condition] || condition}</p>
              <p className="text-sm opacity-80">Percepiti {Math.round(current.apparent_temperature ?? current.temperature_2m ?? 0)}°</p>
            </div>
            <Icon size={72} className="opacity-90" />
          </div>

          <div className="mt-6 grid grid-cols-3 gap-3">
            <Stat icon={<Wind size={14} />} label="Vento" value={`${Math.round(current.wind_speed_10m ?? 0)} km/h`} />
            <Stat icon={<Droplets size={14} />} label="Umidità" value={`${current.relative_humidity_2m ?? 0}%`} />
            <Stat icon={<Sunrise size={14} />} label="Alba" value={daily.sunrise?.[0]?.split("T")[1] || "—"} />
          </div>
        </div>
      </div>

      {/* Hourly */}
      {hourlySlice.length > 0 && (
        <div className="rounded-3xl border border-border bg-card p-5" data-testid="weather-hourly">
          <p className="label-caps mb-4">Prossime 24 ore</p>
          <div className="flex gap-4 overflow-x-auto hscroll pb-1">
            {hourlySlice.map((h, i) => {
              const cond = mapCode(h.code);
              const HIcon = ICONS[cond] || Sun;
              return (
                <div key={i} className="flex flex-col items-center gap-2 min-w-[60px]">
                  <span className="text-xs text-muted-foreground font-mono">{h.t.split("T")[1]?.slice(0,5)}</span>
                  <HIcon size={20} />
                  <span className="font-mono text-sm">{Math.round(h.temp)}°</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 10 day forecast */}
      {(daily.time || []).length > 0 && (
        <div className="rounded-3xl border border-border bg-card p-5" data-testid="weather-daily">
          <p className="label-caps mb-4">Previsione {daily.time.length} giorni</p>
          <div className="space-y-1">
            {daily.time.map((d, i) => {
              const cond = mapCode(daily.weather_code?.[i]);
              const DIcon = ICONS[cond] || Sun;
              const dn = new Date(d);
              return (
                <div key={d} className="flex items-center gap-4 py-2 border-b border-border last:border-0">
                  <div className="w-12 text-sm font-medium">{i === 0 ? "Oggi" : DAYNAMES[dn.getDay()]}</div>
                  <DIcon size={18} className="text-muted-foreground" />
                  <div className="flex-1 text-xs text-muted-foreground">
                    {daily.precipitation_probability_max?.[i] ?? 0}% pioggia
                  </div>
                  <div className="font-mono text-sm">
                    <span className="text-muted-foreground">{Math.round(daily.temperature_2m_min?.[i] ?? 0)}°</span>
                    <span className="mx-2">—</span>
                    <span>{Math.round(daily.temperature_2m_max?.[i] ?? 0)}°</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Historical prediction for trip dates */}
      {historical && historical.time?.length > 0 && (
        <div className="rounded-3xl border border-border bg-gradient-to-br from-[var(--sand)]/30 to-transparent p-5" data-testid="weather-historical">
          <p className="label-caps mb-3">Stima storica per le date del tuo viaggio · anno scorso</p>
          <p className="text-sm text-muted-foreground mb-4">Basata sullo stesso intervallo dell'anno scorso — un buon indicatore delle condizioni tipiche.</p>
          <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-3">
            {historical.time.slice(0, 12).map((d, i) => {
              const cond = mapCode(historical.weather_code?.[i]);
              const HIcon = ICONS[cond] || Sun;
              return (
                <div key={d} className="rounded-2xl bg-background border border-border p-3 flex items-center gap-3">
                  <HIcon size={24} className="text-[var(--ocean)]" />
                  <div>
                    <div className="text-xs text-muted-foreground font-mono">{d}</div>
                    <div className="font-mono text-sm">
                      {Math.round(historical.temperature_2m_min?.[i] ?? 0)}° / {Math.round(historical.temperature_2m_max?.[i] ?? 0)}°
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ icon, label, value }) {
  return (
    <div className="rounded-2xl bg-white/15 backdrop-blur-sm border border-white/25 p-3">
      <div className="flex items-center gap-1 text-xs opacity-80">{icon} {label}</div>
      <div className="mt-1 font-mono">{value}</div>
    </div>
  );
}

function mapCode(code) {
  if (code == null) return "clear";
  if (code === 0 || code === 1) return "clear";
  if (code === 2) return "partly_cloudy";
  if (code === 3) return "overcast";
  if (code === 45 || code === 48) return "fog";
  if (code >= 51 && code <= 57) return "drizzle";
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if (code >= 71 && code <= 77) return "snow";
  if (code >= 95) return "thunder";
  return "clear";
}
