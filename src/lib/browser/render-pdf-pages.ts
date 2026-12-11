import fs from "node:fs";
import path from "node:path";
import { launchChromiumBrowser } from "./launch-chromium";

export interface RenderedPdfPage {
  pageNumber: number;
  dataUrl: string;
}

/**
 * Renders specific PDF pages to PNG data URLs inside headless Chromium using
 * pdfjs-dist. Works in Vercel/Lambda serverless environments without native
 * Node canvas bindings (@napi-rs/canvas).
 */
export async function renderPdfPagesWithChromium(
  buffer: Buffer,
  options: {
    partial?: number[];
    first?: number;
    desiredWidth?: number;
  }
): Promise<RenderedPdfPage[]> {
  const desiredWidth = options.desiredWidth ?? 1100;
  const pdfMjsPath = path.join(
    process.cwd(),
    "node_modules/pdfjs-dist/build/pdf.min.mjs"
  );
  const workerMjsPath = path.join(
    process.cwd(),
    "node_modules/pdfjs-dist/build/pdf.worker.min.mjs"
  );

  const [pdfMjs, workerMjs] = await Promise.all([
    fs.promises.readFile(pdfMjsPath),
    fs.promises.readFile(workerMjsPath),
  ]);

  const browser = await launchChromiumBrowser();
  try {
    const page = await browser.newPage();
    await page.route("http://pdfjs.local/**", async (route) => {
      const url = route.request().url();
      if (url.endsWith("pdf.min.mjs")) {
        return route.fulfill({
          status: 200,
          contentType: "application/javascript",
          body: pdfMjs,
        });
      }
      if (url.endsWith("pdf.worker.min.mjs")) {
        return route.fulfill({
          status: 200,
          contentType: "application/javascript",
          body: workerMjs,
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "text/html",
        body: "<!doctype html><html><body></body></html>",
      });
    });

    await page.goto("http://pdfjs.local/index.html", {
      waitUntil: "domcontentloaded",
    });

    const shots = await page.evaluate(
      async ({
        pdfB64,
        partial,
        first,
        targetWidth,
      }: {
        pdfB64: string;
        partial?: number[];
        first?: number;
        targetWidth: number;
      }) => {
        const pdfjsUrl = "http://pdfjs.local/pdf.min.mjs";
        const dynamicImport = new Function("u", "return import(u)") as (
          u: string
        ) => Promise<{
          GlobalWorkerOptions: { workerSrc: string };
          getDocument: (src: { data: Uint8Array }) => {
            promise: Promise<{
              numPages: number;
              getPage: (n: number) => Promise<{
                getViewport: (opts: { scale: number }) => {
                  width: number;
                  height: number;
                };
                render: (opts: {
                  canvasContext: CanvasRenderingContext2D;
                  viewport: { width: number; height: number };
                }) => { promise: Promise<void> };
              }>;
            }>;
          };
        }>;
        const pdfjs = await dynamicImport(pdfjsUrl);

        pdfjs.GlobalWorkerOptions.workerSrc =
          "http://pdfjs.local/pdf.worker.min.mjs";

        const bin = atob(pdfB64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) {
          bytes[i] = bin.charCodeAt(i);
        }

        const doc = await pdfjs.getDocument({ data: bytes }).promise;
        const pageNumbers =
          Array.isArray(partial) && partial.length > 0
            ? partial.filter((n) => n >= 1 && n <= doc.numPages)
            : Array.from(
                { length: Math.min(first ?? doc.numPages, doc.numPages) },
                (_, idx) => idx + 1
              );

        const results: Array<{ pageNumber: number; dataUrl: string }> = [];
        for (const pNum of pageNumbers) {
          const pg = await doc.getPage(pNum);
          const vp1 = pg.getViewport({ scale: 1 });
          const scale = targetWidth / Math.max(1, vp1.width);
          const vp = pg.getViewport({ scale });
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(vp.width);
          canvas.height = Math.round(vp.height);
          const ctx = canvas.getContext("2d");
          if (!ctx) continue;
          await pg.render({ canvasContext: ctx, viewport: vp }).promise;
          results.push({
            pageNumber: pNum,
            dataUrl: canvas.toDataURL("image/png"),
          });
        }
        return results;
      },
      {
        pdfB64: buffer.toString("base64"),
        partial: options.partial,
        first: options.first,
        targetWidth: desiredWidth,
      }
    );

    return shots;
  } finally {
    await browser.close().catch(() => {});
  }
}
