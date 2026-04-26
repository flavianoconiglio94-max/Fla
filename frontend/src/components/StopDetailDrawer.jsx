import React, { useEffect, useState } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { api, API } from "@/lib/api";
import { toast } from "sonner";
import { ExternalLink, Save, Sparkles, Star, Trash2, Camera, X, FileText, Plane, Hotel } from "lucide-react";

const TYPES = ["attraction", "restaurant", "bar", "hotel", "transport", "other"];
const TYPE_LABELS = {
  attraction: "attrazione",
  restaurant: "ristorante",
  bar: "bar",
  hotel: "hotel",
  transport: "trasporto",
  other: "altro",
};

export default function StopDetailDrawer({ stop, onClose, reload, trip }) {
  const [form, setForm] = useState({ ...stop });
  const [loadingAi, setLoadingAi] = useState(false);
  const [placeQ, setPlaceQ] = useState(stop.address || "");
  const [placeSugg, setPlaceSugg] = useState([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [photos, setPhotos] = useState([]);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [linkedDocs, setLinkedDocs] = useState([]);

  const sessionToken = (typeof window !== "undefined" && localStorage.getItem("stp_token")) || "";
  const docRawUrl = (id) => {
    const u = `${API}/documents/${id}/raw`;
    return sessionToken ? `${u}?token=${encodeURIComponent(sessionToken)}` : u;
  };

  const loadPhotos = async () => {
    try {
      const r = await api.get(`/stops/${stop.id}/photos`);
      setPhotos(r.data.photos || []);
    } catch {}
  };

  const loadLinkedDocs = async () => {
    try {
      const r = await api.get(`/stops/${stop.id}/documents`);
      setLinkedDocs(r.data || []);
    } catch {}
  };

  useEffect(() => {
    setForm({ ...stop });
    setPlaceQ(stop.address || "");
    setPlaceSugg([]);
    loadPhotos();
    loadLinkedDocs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stop]);

  const searchPlace = async (q) => {
    setPlaceQ(q);
    if (q.length < 3) { setPlaceSugg([]); return; }
    try {
      const params = { q, limit: 8 };
      if (trip.destination_lat) { params.lat = trip.destination_lat; params.lng = trip.destination_lng; }
      const r = await api.get("/places/search", { params });
      setPlaceSugg(r.data.results || []);
    } catch {}
  };

  const pickPlace = (p) => {
    const photo_url = p.photo_ref ? `${API}/places/photo?ref=${encodeURIComponent(p.photo_ref)}&maxwidth=800` : form.photo_url;
    setForm(f => ({
      ...f,
      lat: p.lat, lng: p.lng,
      address: p.address || p.display_name,
      place_id: p.place_id || null,
      rating: p.rating || f.rating,
      photo_url,
    }));
    setPlaceQ(p.address || p.display_name);
    setPlaceSugg([]);
  };

  const save = async () => {
    try {
      const payload = {
        name: form.name,
        type: form.type,
        time: form.time || null,
        duration_min: form.duration_min,
        notes: form.notes || null,
        description: form.description || null,
        lat: form.lat,
        lng: form.lng,
        address: form.address || null,
        place_id: form.place_id || null,
        rating: form.rating || null,
        photo_url: form.photo_url || null,
      };
      await api.patch(`/stops/${stop.id}`, payload);
      toast.success("Salvato");
      reload();
      onClose();
    } catch { toast.error("Salvataggio fallito"); }
  };

  const del = async () => {
    try {
      await api.delete(`/stops/${stop.id}`);
      toast.success("Eliminato");
      setConfirmDelete(false);
      reload();
      onClose();
    } catch { toast.error("Eliminazione fallita"); }
  };

  const genDescription = async () => {
    setLoadingAi(true);
    try {
      const r = await api.post("/ai/describe", { name: form.name, location: trip.destination, type: form.type });
      let desc = r.data.description;
      let photo = null;
      try {
        const w = await api.get("/places/wiki", { params: { name: form.name } });
        photo = w.data.photo_url;
        if (w.data.description && !desc) desc = w.data.description;
      } catch {}
      const update = { description: desc };
      if (photo) update.photo_url = photo;
      await api.patch(`/stops/${stop.id}`, update);
      setForm(f => ({ ...f, ...update }));
      toast.success("Descrizione AI aggiunta");
      reload();
    } catch { toast.error("AI fallita"); }
    finally { setLoadingAi(false); }
  };

  const genRating = async () => {
    setLoadingAi(true);
    try {
      const r = await api.post("/ai/rating", { name: form.name, location: trip.destination, type: form.type });
      await api.patch(`/stops/${stop.id}`, { rating: r.data.rating, notes: (form.notes || "") + (form.notes ? "\n" : "") + (r.data.reviews_summary || "") });
      setForm(f => ({ ...f, rating: r.data.rating }));
      toast.success(`${r.data.rating}★ aggiunto`);
      reload();
    } catch { toast.error("AI fallita"); }
    finally { setLoadingAi(false); }
  };

  const uploadPhoto = async (file) => {
    if (!file) return;
    setPhotoUploading(true);
    const fd = new FormData();
    fd.append("file", file);
    try {
      await api.post(`/stops/${stop.id}/photos`, fd, { headers: { "Content-Type": "multipart/form-data" } });
      toast.success("Foto caricata");
      loadPhotos();
    } catch { toast.error("Upload fallito"); }
    finally { setPhotoUploading(false); }
  };

  const deletePhoto = async (pid) => {
    try {
      await api.delete(`/photos/${pid}`);
      setPhotos(ps => ps.filter(p => p.id !== pid));
    } catch { toast.error("Errore"); }
  };

  const gmapsUrl = form.place_id
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(form.name || "")}&query_place_id=${form.place_id}`
    : form.address
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(form.address)}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent((form.name || "") + " " + trip.destination)}`;

  return (
    <Sheet open={true} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full sm:max-w-md overflow-y-auto" data-testid="stop-detail-drawer">
        <SheetHeader>
          <SheetTitle className="font-display text-2xl tracking-tight">{form.name}</SheetTitle>
          <SheetDescription>
            {form.type} {form.rating && <span className="inline-flex items-center gap-1 ml-2 text-amber-600"><Star size={12} className="fill-current" /> {form.rating.toFixed(1)}</span>}
          </SheetDescription>
        </SheetHeader>

        {form.photo_url && (
          <div className="my-4 rounded-2xl overflow-hidden">
            <img src={form.photo_url} alt={form.name} className="w-full h-44 object-cover" />
          </div>
        )}

        {form.description && (
          <p className="text-sm text-muted-foreground leading-relaxed my-3" data-testid="stop-description">{form.description}</p>
        )}

        <div className="flex gap-2 my-3 flex-wrap">
          <Button size="sm" variant="outline" className="rounded-full" onClick={genDescription} disabled={loadingAi} data-testid="stop-ai-describe-btn">
            <Sparkles size={12} className="mr-1" /> Descrizione AI + foto
          </Button>
          {["restaurant", "bar"].includes(form.type) && (
            <Button size="sm" variant="outline" className="rounded-full" onClick={genRating} disabled={loadingAi} data-testid="stop-ai-rate-btn">
              <Star size={12} className="mr-1" /> Rating AI
            </Button>
          )}
          <a href={gmapsUrl} target="_blank" rel="noreferrer">
            <Button size="sm" variant="outline" className="rounded-full" data-testid="stop-gmaps-link">
              <ExternalLink size={12} className="mr-1" /> Google Maps
            </Button>
          </a>
        </div>

        <div className="space-y-4 mt-5">
          <div>
            <Label className="label-caps">Nome</Label>
            <Input value={form.name || ""} onChange={e => setForm({ ...form, name: e.target.value })} className="mt-2" data-testid="stop-name-input" />
          </div>
          <div className="relative">
            <Label className="label-caps">Posizione esatta (Maps)</Label>
            <Input
              value={placeQ}
              onChange={e => searchPlace(e.target.value)}
              placeholder="Cerca ristoranti, hotel, attrazioni…"
              className={`mt-2 ${form.lat ? "border-[var(--sage)]" : ""}`}
              data-testid="stop-place-input"
            />
            {form.lat && (
              <span className="absolute right-3 top-9 text-xs text-[var(--sage)] font-mono">✓ fissato</span>
            )}
            {placeSugg.length > 0 && (
              <div className="absolute z-20 left-0 right-0 mt-1 rounded-xl border border-border bg-popover shadow-lg max-h-72 overflow-y-auto">
                {placeSugg.map((p, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => pickPlace(p)}
                    className="block w-full text-left px-4 py-2 text-sm hover:bg-secondary border-b border-border last:border-0"
                    data-testid={`stop-place-sugg-${i}`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-medium truncate">{p.name}</span>
                      {p.type && <span className="text-[10px] uppercase tracking-wider text-[var(--terracotta)] bg-[var(--terracotta)]/10 px-1.5 py-0.5 rounded whitespace-nowrap">{p.type}</span>}
                      {p.rating && <span className="ml-auto text-xs text-amber-600 whitespace-nowrap">★ {p.rating.toFixed(1)}</span>}
                    </div>
                    <div className="text-xs text-muted-foreground line-clamp-1 mt-0.5">{p.display_name}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="label-caps">Orario</Label>
              <Input type="time" step="300" value={form.time || ""} onChange={e => setForm({ ...form, time: e.target.value })} className="mt-2 h-10 rounded-xl" data-testid="stop-time-input" />
            </div>
            <div>
              <Label className="label-caps">Durata (min)</Label>
              <Input
                type="number"
                min="0"
                step="5"
                value={form.duration_min === null || form.duration_min === undefined ? "" : form.duration_min}
                onChange={e => {
                  const v = e.target.value;
                  setForm({ ...form, duration_min: v === "" ? null : parseInt(v, 10) });
                }}
                className="mt-2 h-10 rounded-xl"
                data-testid="stop-duration-input"
              />
            </div>
          </div>
          <div>
            <Label className="label-caps">Tipo</Label>
            <Select value={form.type} onValueChange={v => setForm({ ...form, type: v })}>
              <SelectTrigger className="mt-2" data-testid="stop-type-select"><SelectValue /></SelectTrigger>
              <SelectContent>
                {TYPES.map(t => <SelectItem key={t} value={t}>{TYPE_LABELS[t] || t}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="label-caps">Note</Label>
            <Textarea value={form.notes || ""} onChange={e => setForm({ ...form, notes: e.target.value })} rows={4} className="mt-2" data-testid="stop-notes-input" />
          </div>
        </div>

        {/* Linked documents (tickets, hotel reservations) */}
        <div className="mt-6" data-testid="stop-linked-docs">
          <div className="flex items-center justify-between mb-3">
            <Label className="label-caps">Biglietti & documenti</Label>
            <span className="text-xs text-muted-foreground">{linkedDocs.length}</span>
          </div>
          {linkedDocs.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Nessun biglietto collegato. Vai alla scheda <span className="font-medium">Documenti</span> e usa "Collega a tappa" per agganciare un biglietto a questa tappa.
            </p>
          ) : (
            <div className="space-y-2">
              {linkedDocs.map(d => {
                const T = d.doc_type === "flight" ? Plane : d.doc_type === "hotel" ? Hotel : FileText;
                return (
                  <a
                    key={d.id}
                    href={docRawUrl(d.id)}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-3 p-3 rounded-2xl border border-border bg-secondary/30 hover:bg-secondary/60 transition"
                    data-testid={`stop-doc-${d.id}`}
                  >
                    <div className="w-9 h-9 rounded-xl bg-[var(--terracotta)]/10 text-[var(--terracotta)] flex items-center justify-center flex-shrink-0">
                      <T size={16} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-sm truncate">{d.filename}</div>
                      <div className="text-xs text-muted-foreground uppercase tracking-wider">{d.doc_type || "documento"}</div>
                    </div>
                    <ExternalLink size={14} className="text-muted-foreground flex-shrink-0" />
                  </a>
                );
              })}
            </div>
          )}
        </div>

        {/* Photo Log */}
        <div className="mt-6" data-testid="stop-photo-log">
          <div className="flex items-center justify-between mb-3">
            <Label className="label-caps">Diario fotografico</Label>
            <label className="cursor-pointer inline-flex items-center gap-1.5 text-xs px-3 h-8 rounded-full bg-[var(--terracotta)] text-white hover:bg-[#C46B4D] transition">
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={e => e.target.files?.[0] && uploadPhoto(e.target.files[0])}
                data-testid="stop-photo-input"
              />
              <Camera size={12} /> {photoUploading ? "Caricamento…" : "Aggiungi foto"}
            </label>
          </div>
          {photos.length === 0 ? (
            <p className="text-xs text-muted-foreground">Nessuna foto ancora. Immortala questo momento.</p>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {photos.map(p => (
                <div key={p.id} className="relative group rounded-xl overflow-hidden aspect-square bg-secondary" data-testid={`stop-photo-${p.id}`}>
                  <img
                    src={`${API}/photos/${p.id}/raw`}
                    alt="stop"
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                  <button
                    onClick={() => deletePhoto(p.id)}
                    className="absolute top-1 right-1 bg-black/60 text-white rounded-full w-6 h-6 flex items-center justify-center opacity-0 group-hover:opacity-100 transition"
                    data-testid={`stop-photo-del-${p.id}`}
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex gap-2 mt-6">
          <Button onClick={save} className="rounded-full bg-foreground text-background flex-1" data-testid="stop-save-btn">
            <Save size={14} className="mr-2" /> Salva
          </Button>
          <Button onClick={() => setConfirmDelete(true)} variant="outline" className="rounded-full text-destructive border-destructive/30 hover:bg-destructive/10" data-testid="stop-delete-btn">
            <Trash2 size={14} />
          </Button>
        </div>

        <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
          <AlertDialogContent data-testid="stop-delete-dialog">
            <AlertDialogHeader>
              <AlertDialogTitle className="font-display text-2xl">Eliminare questa tappa?</AlertDialogTitle>
              <AlertDialogDescription>
                "{form.name}" verrà rimossa dall'itinerario. Non puoi annullare questa azione.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel data-testid="stop-delete-cancel">Annulla</AlertDialogCancel>
              <AlertDialogAction onClick={del} className="bg-destructive text-destructive-foreground hover:bg-destructive/90" data-testid="stop-delete-confirm">
                Elimina
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </SheetContent>
    </Sheet>
  );
}
