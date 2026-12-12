const MAX_BYTES = 8 * 1024 * 1024;
const OK_TYPE = /^image\/(jpeg|png|webp|gif|avif|bmp)\b/i;
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const UPSTREAM_HEADERS = {
  'User-Agent': BROWSER_UA,
  'Accept': 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
  'Referer': 'https://anilist.co/',
  'Sec-Fetch-Dest': 'image',
  'Sec-Fetch-Mode': 'no-cors',
  'Sec-Fetch-Site': 'cross-site'
};

function allowed(host) {
  return host === 's4.anilist.co' || host.endsWith('.anilist.co') || host === 'img.anili.st';
}

function forbidden(target) {
  return target.protocol !== 'https:' ||
    !!target.username ||
    !!target.password ||
    (!!target.port && target.port !== '443') ||
    !allowed(target.hostname);
}

async function fetchUpstream(target) {
  let current = target;
  for (let i = 0; i < 4; i++) {
    const res = await fetch(current.toString(), {
      headers: UPSTREAM_HEADERS,
      redirect: 'manual'
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('Location');
      if (!loc) return { error: 'redirect' };
      let next;
      try {
        next = new URL(loc, current);
      } catch {
        return { error: 'redirect' };
      }
      if (forbidden(next)) return { error: 'forbidden' };
      current = next;
      continue;
    }
    if (!res.ok) return { error: 'upstream', status: res.status };
    return { res };
  }
  return { error: 'redirect' };
}

export async function onRequestGet({ request }) {
  const raw = new URL(request.url).searchParams.get('url');
  if (!raw) return new Response('Missing url', { status: 400 });

  let target;
  try {
    target = new URL(raw);
  } catch {
    return new Response('Invalid url', { status: 400 });
  }

  // Security: strictly allow only AniList's official HTTPS image CDN.
  if (forbidden(target)) {
    return new Response('Forbidden host', { status: 403 });
  }

  let result;
  try {
    result = await fetchUpstream(target);
  } catch {
    return new Response('Upstream error', { status: 502 });
  }

  if (result.error === 'forbidden') return new Response('Forbidden host', { status: 403 });
  if (result.error) {
    if (result.status) console.error('AniDNA image proxy upstream status', result.status);
    return new Response('Upstream error', { status: 502 });
  }

  const upstream = result.res;

  // Redirects must also stay on the allowlisted AniList CDN.
  if (!allowed(new URL(upstream.url).hostname)) {
    return new Response('Forbidden host', { status: 403 });
  }

  const type = (upstream.headers.get('Content-Type') || '').split(';')[0].trim();
  if (!OK_TYPE.test(type)) return new Response('Unsupported media type', { status: 415 });

  const len = Number(upstream.headers.get('Content-Length') || 0);
  if (len > MAX_BYTES) return new Response('Image too large', { status: 413 });

  const buf = await upstream.arrayBuffer();
  if (buf.byteLength > MAX_BYTES) return new Response('Image too large', { status: 413 });

  const headers = new Headers();
  headers.set('Content-Type', type);
  headers.set('Content-Length', String(buf.byteLength));
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Cache-Control', 'public, max-age=86400, immutable');
  headers.set('X-Content-Type-Options', 'nosniff');

  return new Response(buf, { status: 200, headers });
}
