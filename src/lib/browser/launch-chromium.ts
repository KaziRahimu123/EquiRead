import type { Browser } from "playwright-core";

/**
 * Launches headless Chromium reliably in both local dev (`playwright`)
 * and Vercel / AWS Lambda serverless environments (`playwright-core` + `@sparticuz/chromium`).
 */
export async function launchChromiumBrowser(): Promise<Browser> {
  const isServerless = Boolean(
    process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
  );

  if (!isServerless) {
    try {
      const { chromium } = await import("playwright");
      return (await chromium.launch({ headless: true })) as unknown as Browser;
    } catch {
      // Fall through to @sparticuz/chromium if local playwright binary is missing
    }
  }

  const [{ chromium: pwChromium }, sparticuz] = await Promise.all([
    import("playwright-core"),
    import("@sparticuz/chromium"),
  ]);

  const chromiumPkg = sparticuz.default;
  chromiumPkg.setGraphicsMode = false;
  const executablePath = await chromiumPkg.executablePath();

  return await pwChromium.launch({
    args: [...chromiumPkg.args, "--disable-dev-shm-usage"],
    executablePath,
    headless: true,
  });
}
