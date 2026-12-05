import puppeteer, { type Browser, type Protocol } from 'puppeteer-core';

/**
 * Where Chrome comes from.
 *
 * Production runs on Vercel serverless functions, which ship no browser at
 * all — the full `puppeteer` package used before could only ever launch on a
 * developer's machine, which is why no report snapshot was saved in
 * production. On Vercel (and any Lambda-style host) we use
 * @sparticuz/chromium, a Chromium build made to run inside those functions.
 * Everywhere else we use the Chrome already installed on the machine;
 * CHROME_BIN overrides the default path.
 */
const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);

function localChromePath(): string {
  if (process.env.CHROME_BIN) return process.env.CHROME_BIN;
  switch (process.platform) {
    case 'win32':
      return 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
    case 'darwin':
      return '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
    default:
      return '/usr/bin/google-chrome';
  }
}

async function launchBrowser(): Promise<Browser> {
  if (isServerless) {
    const chromium = (await import('@sparticuz/chromium')).default;
    return puppeteer.launch({
      executablePath: await chromium.executablePath(),
      args: chromium.args,
      headless: 'shell',
    });
  }
  return puppeteer.launch({
    executablePath: localChromePath(),
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    headless: true,
  });
}

export async function generateReportPdf(url: string, cookies: Protocol.Network.CookieParam[]): Promise<Buffer> {
  const browser = await launchBrowser();

  try {
    const page = await browser.newPage();

    // Set authentication cookies
    if (cookies && cookies.length > 0) {
      await page.setCookie(...(cookies as any[]));
    }

    // Set viewport to A4 size (approximate)
    await page.setViewport({ width: 794, height: 1123, deviceScaleFactor: 2 });

    // Go to the report page
    await page.goto(url, { waitUntil: 'networkidle0', timeout: 30000 });

    // The report loads its data, question bank and CMS text in the browser.
    // Only print once ReportDocument says it has finished; otherwise we could
    // freeze a "Loading…" screen or a sign-in redirect into the permanent
    // snapshot. Throws after 30s, which skips the snapshot instead.
    if (!url.startsWith('data:')) {
      await page.waitForSelector('[data-report-ready="true"]', { timeout: 30000 });
    }

    // Enforce print media
    await page.emulateMediaType('print');

    // Generate PDF
    const pdfBuffer = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '0', right: '0', bottom: '0', left: '0' },
    });

    return Buffer.from(pdfBuffer);
  } finally {
    await browser.close();
  }
}
