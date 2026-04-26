import React, { useEffect, useRef, useState } from "react";
import { api, API } from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { FileText, Plane, Hotel, Upload, Plus, Trash2, CheckCircle2, MapPin, Link as LinkIcon } from "lucide-react";

export default function DocumentArchive({ trip, stops, reload }) {
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const fileRef = useRef(null);

  const sessionToken = (typeof window !== "undefined" && localStorage.getItem("stp_token")) || "";

  useEffect(() => { load(); }, [trip.id]);

  const load = async () => {
    try {
      const r = await api.get(`/trips/${trip.id}/documents`);
      setDocs(r.data);
    } catch {}
    setLoading(false);
  };

  const upload = async (file) => {
    setUploading(true);
    const fd = new FormData();
    fd.append("file", file);
    try {
      const r = await api.post(`/trips/${trip.id}/documents/upload`, fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      toast.success(r.data.doc_type ? `OCR: ${r.data.doc_type}` : "Caricato");
      load();
    } catch {
      toast.error("Upload fallito");
    } finally { setUploading(false); }
  };

  const apply = async (doc) => {
    try {
      await api.post(`/trips/${trip.id}/documents/apply`, { doc_id: doc.id, day: 1 });
      toast.success("Aggiunto all'itinerario");
      load();
      reload();
    } catch { toast.error("Impossibile applicare"); }
  };

  const linkToStop = async (doc, stopId) => {
    try {
      await api.patch(`/documents/${doc.id}`, { stop_id: stopId || null });
      toast.success(stopId ? "Documento collegato alla tappa" : "Collegamento rimosso");
      load();
    } catch { toast.error("Impossibile collegare"); }
  };

  const del = async () => {
    if (!toDelete) return;
    try {
      await api.delete(`/documents/${toDelete.id}`);
      toast.success("Eliminato");
      setToDelete(null);
      load();
    } catch { toast.error("Eliminazione fallita"); }
  };

  // Build raw URL with token query param so the browser can open in a new tab without auth header
  const rawUrl = (id) => {
    const u = `${API}/documents/${id}/raw`;
    return sessionToken ? `${u}?token=${encodeURIComponent(sessionToken)}` : u;
  };

  const stopName = (sid) => stops?.find(s => s.id === sid)?.name;

  return (
    <div className="space-y-6" data-testid="document-archive">
      {/* Upload dropzone */}
      <div
        className="rounded-3xl border-2 border-dashed border-border bg-card/50 p-10 text-center cursor-pointer hover:border-[var(--terracotta)] transition"
        onClick={() => fileRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (e.dataTransfer.files?.[0]) upload(e.dataTransfer.files[0]);
        }}
        data-testid="doc-upload-dropzone"
      >
        <input
          ref={fileRef}
          type="file"
          accept="image/*,.pdf"
          className="hidden"
          onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
          data-testid="doc-upload-input"
        />
        <Upload className="mx-auto mb-3 text-muted-foreground" size={28} />
        <p className="font-display text-xl">Trascina qui i tuoi biglietti</p>
        <p className="text-sm text-muted-foreground mt-1">
          PDF o immagine di un volo/hotel — estrarremo i dati e li aggiungeremo all'itinerario.
        </p>
        <Button className="rounded-full bg-[var(--terracotta)] hover:bg-[#C46B4D] text-white mt-4" disabled={uploading} data-testid="doc-upload-btn">
          <Upload size={14} className="mr-2" /> {uploading ? "Analisi…" : "Scegli file"}
        </Button>
      </div>

      {/* Archive */}
      {loading ? (
        <div className="h-40 rounded-3xl bg-muted animate-pulse" />
      ) : docs.length === 0 ? (
        <p className="text-center text-muted-foreground py-8">Nessun documento ancora.</p>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {docs.map((d) => {
            const ocr = d.ocr_data || {};
            const type = d.doc_type || "other";
            const TIcon = type === "flight" ? Plane : type === "hotel" ? Hotel : FileText;
            return (
              <div key={d.id} className="rounded-3xl bg-card border border-border p-5" data-testid={`doc-card-${d.id}`}>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-[var(--terracotta)]/10 text-[var(--terracotta)] flex items-center justify-center">
                      <TIcon size={18} />
                    </div>
                    <div>
                      <div className="label-caps">{type}</div>
                      <div className="font-display text-lg truncate max-w-[220px]">{d.filename}</div>
                    </div>
                  </div>
                  <button onClick={() => setToDelete(d)} className="text-muted-foreground hover:text-destructive" data-testid={`doc-delete-${d.id}`}>
                    <Trash2 size={14} />
                  </button>
                </div>

                {type === "flight" && (
                  <div className="mt-3 text-sm space-y-1 font-mono">
                    <div>{ocr.airline} {ocr.flight_number}</div>
                    <div>{ocr.from} → {ocr.to}</div>
                    <div className="text-muted-foreground">{ocr.departure_datetime}</div>
                  </div>
                )}
                {type === "hotel" && (
                  <div className="mt-3 text-sm space-y-1 font-mono">
                    <div>{ocr.hotel_name}</div>
                    <div className="text-muted-foreground">{ocr.check_in} → {ocr.check_out}</div>
                    <div className="text-xs text-muted-foreground">{ocr.address}</div>
                  </div>
                )}
                {type === "other" && ocr.summary && (
                  <p className="mt-3 text-sm text-muted-foreground">{ocr.summary}</p>
                )}

                <div className="mt-4 flex flex-wrap gap-2 items-center">
                  {(type === "flight" || type === "hotel") && !d.stop_id && (
                    <Button size="sm" onClick={() => apply(d)} className="rounded-full bg-foreground text-background" data-testid={`doc-apply-${d.id}`}>
                      <Plus size={12} className="mr-1" /> Aggiungi all'itinerario
                    </Button>
                  )}

                  {/* Stop linker */}
                  <div className="flex items-center gap-2 min-w-0">
                    <LinkIcon size={12} className="text-muted-foreground flex-shrink-0" />
                    <Select
                      value={d.stop_id || "none"}
                      onValueChange={(v) => linkToStop(d, v === "none" ? null : v)}
                    >
                      <SelectTrigger className="h-8 rounded-full text-xs min-w-[160px]" data-testid={`doc-link-stop-${d.id}`}>
                        <SelectValue placeholder="Collega a tappa" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">— Nessuna tappa —</SelectItem>
                        {(stops || []).map(s => (
                          <SelectItem key={s.id} value={s.id}>
                            G{s.day} · {s.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {d.stop_id && (
                    <span className="inline-flex items-center gap-1 text-xs text-[var(--sage)] font-medium" data-testid={`doc-linked-${d.id}`}>
                      <CheckCircle2 size={12} /> {stopName(d.stop_id) || "tappa"}
                    </span>
                  )}

                  <a
                    href={rawUrl(d.id)}
                    target="_blank"
                    rel="noreferrer"
                    className="ml-auto text-xs text-muted-foreground hover:text-foreground underline underline-offset-4"
                    data-testid={`doc-view-${d.id}`}
                  >
                    Vedi originale
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent data-testid="doc-delete-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-2xl">Eliminare il documento?</AlertDialogTitle>
            <AlertDialogDescription>
              "{toDelete?.filename}" verrà rimosso dall'archivio. Non puoi annullare questa azione.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annulla</AlertDialogCancel>
            <AlertDialogAction onClick={del} className="bg-destructive text-destructive-foreground hover:bg-destructive/90" data-testid="doc-delete-confirm">
              Elimina
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
