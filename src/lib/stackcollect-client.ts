// Shared access to the Lovable-managed StackCollect database.
//
// Dec 2026: Lovable is locking these tables so the public (anon) key can no
// longer read or write them. When PARTNER_DATA_SECRET is set, every call goes
// through Lovable's `partner-data` proxy instead: same table, query string,
// method and body, with the secret in `x-proxy-secret` and no apikey header.
// Without the secret we fall back to the old direct /rest/v1 call, so the
// dashboard keeps working while the switch is rolled out.

const URL_ = process.env.STACKCOLLECT_SUPABASE_URL;
const KEY = process.env.STACKCOLLECT_SUPABASE_KEY;
const SECRET = process.env.PARTNER_DATA_SECRET;

export function scConfigured(): boolean {
  return Boolean(URL_ && (SECRET || KEY));
}

/** Full URL for `table?query`, e.g. scRestUrl('nps_scores?select=*'). */
export function scRestUrl(tableAndQuery: string): string {
  const base = SECRET ? '/functions/v1/partner-data/' : '/rest/v1/';
  return `${URL_}${base}${tableAndQuery}`;
}

/** Auth headers for a StackCollect call. Merge any extra headers on top. */
export function scAuthHeaders(): Record<string, string> {
  return SECRET
    ? { 'x-proxy-secret': SECRET }
    : { apikey: KEY ?? '', Authorization: `Bearer ${KEY ?? ''}` };
}
