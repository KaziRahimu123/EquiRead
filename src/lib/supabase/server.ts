import dns from "node:dns";
import https from "node:https";
import net from "node:net";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

// Prefer IPv4 and disable Happy Eyeballs autoSelectFamily so Node's fetch does not stall/timeout on IPv6 to Supabase.
try {
  dns.setDefaultResultOrder("ipv4first");
  if (typeof net.setDefaultAutoSelectFamily === "function") {
    net.setDefaultAutoSelectFamily(false);
  }
} catch {
  // ignore in non-Node runtimes
}

const ipv4Agent = new https.Agent({ family: 4, keepAlive: true });

async function ipv4Fetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const urlStr =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;
  const parsed = new URL(urlStr);

  if (parsed.protocol !== "https:") {
    return fetch(input, init);
  }

  const headers: Record<string, string> = {};
  if (init?.headers) {
    const h = new Headers(init.headers);
    h.forEach((v, k) => {
      headers[k] = v;
    });
  }

  let bodyBuf: Buffer | undefined;
  if (init?.body != null) {
    if (typeof init.body === "string") {
      bodyBuf = Buffer.from(init.body, "utf-8");
    } else if (init.body instanceof Uint8Array) {
      bodyBuf = Buffer.from(init.body);
    } else if (init.body instanceof ArrayBuffer) {
      bodyBuf = Buffer.from(init.body);
    } else {
      bodyBuf = Buffer.from(String(init.body), "utf-8");
    }
    if (!headers["content-length"] && !headers["Content-Length"]) {
      headers["content-length"] = String(bodyBuf.byteLength);
    }
  }

  return await new Promise<Response>((resolve, reject) => {
    const req = https.request(
      parsed,
      {
        method: init?.method ?? "GET",
        headers,
        agent: ipv4Agent,
        family: 4,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          const buf = Buffer.concat(chunks);
          const resHeaders = new Headers();
          for (const [k, v] of Object.entries(res.headers)) {
            if (Array.isArray(v)) {
              for (const item of v) resHeaders.append(k, item);
            } else if (v !== undefined) {
              resHeaders.set(k, v);
            }
          }
          const status = res.statusCode ?? 200;
          const noBody = status === 204 || status === 304;
          resolve(
            new Response(noBody ? null : buf, {
              status,
              statusText: res.statusMessage ?? "",
              headers: resHeaders,
            })
          );
        });
      }
    );

    req.on("error", reject);
    if (init?.signal) {
      if (init.signal.aborted) {
        req.destroy(new Error("The operation was aborted."));
        return;
      }
      init.signal.addEventListener(
        "abort",
        () => req.destroy(new Error("The operation was aborted.")),
        { once: true }
      );
    }
    if (bodyBuf) req.write(bodyBuf);
    req.end();
  });
}

/**
 * Server-side Supabase admin client using the secret key.
 * MUST only be used in Server Components, Route Handlers and Server Actions.
 * Never import this in any file that could be bundled for the browser.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;

  if (!url || !secret) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY environment variables."
    );
  }

  return createClient<Database>(url, secret, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    global: {
      fetch: ipv4Fetch,
    },
  });
}
