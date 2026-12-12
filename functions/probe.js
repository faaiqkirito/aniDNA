// TEMPORARY diagnostic function. Removed after investigating /img 502s.
export async function onRequestGet({ request }) {
  const raw = new URL(request.url).searchParams.get('url');
  if (!raw) return new Response('Missing url', { status: 400 });
  let target;
  try { target = new URL(raw); } catch { return new Response('Invalid url', { status: 400 }); }
  const allowed = target.hostname === 's4.anilist.co' || target.hostname.endsWith('.anilist.co') || target.hostname === 'img.anili.st';
  if (target.protocol !== 'https:' || !allowed) return new Response('Forbidden', { status: 403 });

  const variants = {
    plain: {},
    ua: { 'User-Agent': 'Mozilla/5.0' },
    browser: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Accept': 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      'Referer': 'https://anilist.co/',
      'Sec-Fetch-Dest': 'image',
      'Sec-Fetch-Mode': 'no-cors',
      'Sec-Fetch-Site': 'cross-site'
    },
    botua: { 'User-Agent': 'AniDNA/1.0 (+https://anidna.pages.dev)' }
  };
  const out = {};
  for (const [name, headers] of Object.entries(variants)) {
    try {
      const res = await fetch(target.toString(), { headers, redirect: 'manual' });
      let body = '';
      try { body = (await res.text()).slice(0, 160); } catch {}
      out[name] = { status: res.status, type: res.headers.get('content-type'), body };
    } catch (e) {
      out[name] = { error: String(e), name: e && e.name, cause: e && e.cause && String(e.cause) };
    }
  }
  return new Response(JSON.stringify({ target: target.toString(), out }, null, 2), {
    status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
  });
}
