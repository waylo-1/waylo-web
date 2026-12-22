// Remembers which ad brought a visitor, for this browser tab session.
//
// A Google ad click lands on e.g. https://waylo.app/?utm_source=google&utm_campaign=1234567890
// (Google fills in the campaign ID through the campaign's final URL suffix).
// We save it in sessionStorage, and send it along with sign-in.

export interface Utm {
  utmSource: string;
  campaignId: string;
}

const KEY = 'waylo_utm';

/** Only digits, 1–20 long. Google campaign IDs are numbers; anything else is ignored. */
export function cleanCampaignId(value: unknown): string | null {
  const text = String(value ?? '').trim();
  return /^\d{1,20}$/.test(text) ? text : null;
}

/** Short lowercase word like "google". Anything odd is ignored. */
export function cleanSource(value: unknown): string | null {
  const text = String(value ?? '').trim().toLowerCase();
  return /^[a-z0-9_.-]{1,40}$/.test(text) ? text : null;
}

/** Call once when a page loads. Keeps the FIRST campaign seen in this session. */
export function captureUtm(): void {
  try {
    if (sessionStorage.getItem(KEY)) return; // first campaign wins
    const params = new URLSearchParams(window.location.search);
    const campaignId = cleanCampaignId(params.get('utm_campaign'));
    const utmSource = cleanSource(params.get('utm_source'));
    if (!campaignId || !utmSource) return;
    sessionStorage.setItem(KEY, JSON.stringify({ utmSource, campaignId } satisfies Utm));
  } catch {
    // sessionStorage can be blocked (private mode, strict settings). Never break the page over it.
  }
}

/** The saved campaign for this session, if any. */
export function getStoredUtm(): Utm | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null') as Partial<Utm> | null;
    const campaignId = cleanCampaignId(saved?.campaignId);
    const utmSource = cleanSource(saved?.utmSource);
    return campaignId && utmSource ? { utmSource, campaignId } : null;
  } catch {
    return null;
  }
}
