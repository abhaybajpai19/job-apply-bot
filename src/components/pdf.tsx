"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";

// One loaded document per resume, shared by the thumbnail and the viewer.
const docs = new Map<string, Promise<PDFDocumentProxy>>();

function loadPdf(url: string): Promise<PDFDocumentProxy> {
  let p = docs.get(url);
  if (!p) {
    p = (async () => {
      const pdfjs = await import("pdfjs-dist");
      // Worker is copied to /public by scripts/copy-pdf-worker.mjs (postinstall).
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = new Uint8Array(await res.arrayBuffer());
      return pdfjs.getDocument({ data }).promise;
    })();
    p.catch(() => docs.delete(url));
    docs.set(url, p);
  }
  return p;
}

/** Renders one page into a canvas that fills the parent's width. */
function PdfPage({ doc, pageNo, width }: { doc: PDFDocumentProxy; pageNo: number; width: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ratio, setRatio] = useState(1.414);

  useEffect(() => {
    let cancelled = false;
    let task: { cancel: () => void; promise: Promise<void> } | null = null;
    (async () => {
      const page = await doc.getPage(pageNo);
      if (cancelled || !ref.current || width <= 0) return;
      const base = page.getViewport({ scale: 1 });
      setRatio(base.height / base.width);
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const viewport = page.getViewport({ scale: (width / base.width) * dpr });
      const canvas = ref.current;
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      task = page.render({ canvas, viewport });
      await task.promise.catch(() => {});
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, pageNo, width]);

  return <canvas ref={ref} className="block w-full bg-white" style={{ aspectRatio: `1 / ${ratio}` }} />;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

function useDoc(url: string) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    loadPdf(url).then(
      (d) => alive && setDoc(d),
      (e) => alive && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      alive = false;
    };
  }, [url]);
  return { doc, error };
}

/** All pages stacked like paper sheets, scrollable. */
export function PdfPages({ url }: { url: string }) {
  const { doc, error } = useDoc(url);
  const [ref, width] = useWidth<HTMLDivElement>();
  return (
    <div className="h-full overflow-y-auto bg-slate-100 px-3 py-5 md:px-8">
      <div ref={ref} className="mx-auto w-full max-w-[820px] space-y-5">
        {error && <div className="py-20 text-center text-sm text-red-600">Could not open this PDF ({error})</div>}
        {!doc && !error && <div className="aspect-[1/1.414] w-full animate-pulse rounded-md bg-white shadow-sm" />}
        {doc &&
          Array.from({ length: doc.numPages }, (_, i) => (
            <div key={i} className="overflow-hidden rounded-md border border-slate-200 shadow-sm">
              <PdfPage doc={doc} pageNo={i + 1} width={width} />
            </div>
          ))}
      </div>
    </div>
  );
}

/** Top part of page 1, as a small preview card. */
export function PdfThumb({ url }: { url: string }) {
  const { doc, error } = useDoc(url);
  const [ref, width] = useWidth<HTMLDivElement>();
  return (
    <div ref={ref} className="h-full w-full overflow-hidden bg-white">
      {error ? (
        <div className="flex h-full items-center justify-center text-xs text-slate-400">PDF</div>
      ) : doc ? (
        <PdfPage doc={doc} pageNo={1} width={width} />
      ) : (
        <div className="h-full animate-pulse bg-slate-50" />
      )}
    </div>
  );
}
