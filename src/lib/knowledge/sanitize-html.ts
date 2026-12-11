import * as cheerio from "cheerio";

const BLOCKED_TAGS =
  "script, style, noscript, iframe, object, embed, form, input, button, textarea, select, meta, link, base";

const ALLOWED_URL_PROTOCOLS = /^(?:https?:|mailto:|tel:|#|\/)/i;
const ALLOWED_DATA_IMAGE = /^data:image\/(?:png|jpeg|jpg|gif|webp);base64,[A-Za-z0-9+/=]+$/i;

function isSafeUrl(raw: string): boolean {
  const trimmed = raw.replace(/[\u0000-\u001F\u007F\s]+/g, "").trim();
  if (!trimmed) return true;
  if (ALLOWED_DATA_IMAGE.test(trimmed)) return true;
  if (ALLOWED_URL_PROTOCOLS.test(trimmed)) return true;
  return !/^[a-z][a-z0-9+.-]*:/i.test(trimmed);
}

/**
 * Sanitize user-edited document HTML on the server using Cheerio without
 * requiring jsdom/isomorphic-dompurify at module load time.
 */
export function sanitizeDocumentHtml(rawHtml: string): string {
  const $ = cheerio.load(rawHtml || "", null, false);

  $(BLOCKED_TAGS).remove();

  $("*").each((_idx, el) => {
    const attribs = (el as unknown as { attribs?: Record<string, string> }).attribs;
    if (!attribs) return;

    for (const [attrName, attrVal] of Object.entries(attribs)) {
      const lower = attrName.toLowerCase();
      if (lower.startsWith("on") || lower === "srcdoc") {
        $(el).removeAttr(attrName);
        continue;
      }

      if (
        (lower === "href" ||
          lower === "src" ||
          lower === "xlink:href" ||
          lower === "action" ||
          lower === "formaction") &&
        !isSafeUrl(attrVal ?? "")
      ) {
        $(el).removeAttr(attrName);
      }
    }
  });

  return $.html();
}
