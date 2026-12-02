import { useEffect, useRef, useState } from 'react';
import { Image as ImageIcon, Loader2, ScanLine, Trash2, X, ZoomIn } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { fileToScan } from '@/components/shared/ReceiptScanner';
import { MAX_BULK_RECEIPTS, clampBulkQueueAddition } from '@/lib/bulkReceiptSharing';

export interface ScannedReceiptItem {
  id: string;
  file: File;
  previewUrl: string;
}

interface BulkReceiptScannerProps {
  items: ScannedReceiptItem[];
  onChange: React.Dispatch<React.SetStateAction<ScannedReceiptItem[]>>;
  disabled?: boolean;
}

export function BulkReceiptScanner({ items, onChange, disabled = false }: BulkReceiptScannerProps) {
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState<{ done: number; total: number } | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  // Revoke any remaining object URLs on unmount
  useEffect(() => {
    return () => {
      itemsRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
  }, []);

  const isFull = items.length >= MAX_BULK_RECEIPTS;

  const processFiles = async (rawFiles: File[]) => {
    if (rawFiles.length === 0) return;

    const { allowed, dropped } = clampBulkQueueAddition(items.length, rawFiles.length);
    if (allowed === 0) {
      toast.error(`Maximum of ${MAX_BULK_RECEIPTS} receipts reached. Remove some before adding more.`);
      return;
    }

    if (dropped > 0) {
      toast.warning(`Only ${allowed} of ${rawFiles.length} photos added (limit is ${MAX_BULK_RECEIPTS} receipts).`);
    }

    const toProcess = rawFiles.slice(0, allowed);
    setScanning(true);
    setScanError(null);
    setScanProgress({ done: 0, total: toProcess.length });

    let failedCount = 0;
    const newItems: ScannedReceiptItem[] = [];

    for (let i = 0; i < toProcess.length; i++) {
      const source = toProcess[i]!;
      try {
        const scanned = await fileToScan(source);
        const previewUrl = URL.createObjectURL(scanned);
        newItems.push({
          id: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
          file: scanned,
          previewUrl,
        });
      } catch {
        failedCount += 1;
      }
      setScanProgress({ done: i + 1, total: toProcess.length });
    }

    if (newItems.length > 0) {
      onChange((prev) => {
        const cap = clampBulkQueueAddition(prev.length, newItems.length);
        const accepted = newItems.slice(0, cap.allowed);
        newItems.slice(cap.allowed).forEach((extra) => URL.revokeObjectURL(extra.previewUrl));
        return [...prev, ...accepted];
      });
    }

    if (failedCount > 0) {
      const msg = `${failedCount} photo${failedCount === 1 ? '' : 's'} could not be scanned and ${failedCount === 1 ? 'was' : 'were'} skipped.`;
      setScanError(msg);
      toast.warning(msg);
    }

    setScanning(false);
    setScanProgress(null);
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = event.currentTarget.files ? Array.from(event.currentTarget.files) : [];
    event.currentTarget.value = '';
    if (selected.length > 0) {
      void processFiles(selected);
    }
  };

  const removeItem = (id: string) => {
    onChange((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  const clearAll = () => {
    onChange((prev) => {
      prev.forEach((item) => URL.revokeObjectURL(item.previewUrl));
      return [];
    });
    setScanError(null);
  };

  return (
    <div className="space-y-3" aria-busy={scanning}>
      {/* Status & Clear Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Badge variant={isFull ? 'destructive' : 'secondary'} className="text-xs font-semibold">
            {items.length} / {MAX_BULK_RECEIPTS} scanned
          </Badge>
          {items.length > 0 && (
            <span className="text-xs text-muted-foreground">
              Total {Math.max(1, Math.round(items.reduce((acc, it) => acc + it.file.size, 0) / 1024))} KB
            </span>
          )}
        </div>
        {items.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled || scanning}
            onClick={clearAll}
            className="h-8 text-xs text-destructive hover:text-destructive"
          >
            <Trash2 className="h-3.5 w-3.5 mr-1" />
            Clear All
          </Button>
        )}
      </div>

      {/* Action Buttons */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={disabled || scanning || isFull}
          onClick={() => cameraRef.current?.click()}
          className="h-auto min-h-12 whitespace-normal border-dashed border-primary/50 px-3 py-2.5 text-xs font-semibold text-primary"
        >
          <ScanLine className="h-4 w-4 shrink-0 mr-1.5" />
          {items.length > 0 ? 'Scan Next Receipt (Camera)' : 'Scan Receipt (Camera)'}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={disabled || scanning || isFull}
          onClick={() => galleryRef.current?.click()}
          className="h-auto min-h-12 whitespace-normal border-dashed px-3 py-2.5 text-xs font-semibold"
        >
          <ImageIcon className="h-4 w-4 shrink-0 mr-1.5" />
          Add Multiple from Gallery
        </Button>
      </div>

      {scanning && scanProgress && (
        <div role="status" className="flex items-center gap-2 rounded-lg bg-primary/5 border border-primary/20 px-3 py-2 text-xs text-primary font-medium">
          <Loader2 className="h-4 w-4 animate-spin shrink-0" />
          <span>
            Scanning receipt {scanProgress.done} of {scanProgress.total}…
          </span>
        </div>
      )}

      {scanError && (
        <p role="alert" className="text-xs text-destructive">
          {scanError}
        </p>
      )}

      {/* Scanned Thumbnails Grid */}
      {items.length > 0 && (
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2 max-h-80 overflow-y-auto pr-1 pt-1">
          {items.map((item, idx) => (
            <div
              key={item.id}
              className="group relative rounded-lg border border-border bg-muted/30 overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setLightboxUrl(item.previewUrl)}
                className="block w-full aspect-[3/4] focus:outline-none"
                title={`Preview receipt #${idx + 1}`}
              >
                <img
                  src={item.previewUrl}
                  alt={`Scanned receipt #${idx + 1}`}
                  className="h-full w-full object-cover"
                />
                <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  #{idx + 1}
                </span>
                <span className="absolute bottom-1 right-1 rounded bg-black/60 p-0.5 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                  <ZoomIn className="h-3 w-3" />
                </span>
              </button>
              <button
                type="button"
                aria-label={`Remove receipt #${idx + 1}`}
                disabled={disabled || scanning}
                onClick={() => removeItem(item.id)}
                className="absolute top-1 right-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-white hover:bg-destructive transition-colors"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Hidden inputs */}
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleFileChange}
      />
      <input
        ref={galleryRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <div className="relative max-w-lg w-full max-h-[85vh] flex items-center justify-center">
            <img
              src={lightboxUrl}
              alt="Receipt preview"
              className="max-h-[85vh] w-auto rounded-lg border border-white/20 object-contain bg-black"
            />
            <Button
              type="button"
              size="icon"
              variant="secondary"
              className="absolute top-2 right-2 h-9 w-9 rounded-full"
              onClick={() => setLightboxUrl(null)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
