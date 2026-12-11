const MAX_BYTES = 8 * 1024 * 1024;
const OK_TYPE = /^image\/(jpeg|png|webp|gif|avif|bmp)\b/i;

function allowed(host) {
  return host === 's4.anilist.co' || host.endsWith('.anilist.co') || host === 'img.anili.st';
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
  if (target.protocol !== 'https:' || !allowed(target.hostname)) {
    return new Response('Forbidden host', { status: 403 });
  }

  let upstream;
  try {
    upstream = await fetch(target.toString(), {
      headers: { 'User-Agent': 'AniDNA-ImageProxy/1.0' }
    });
  } catch {
    return new Response('Upstream error', { status: 502 });
  }

  if (!upstream.ok) {
    return new Response('Upstream error', { status: upstream.status || 502 });
  }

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
