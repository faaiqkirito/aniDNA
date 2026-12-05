export async function onRequestGet({ request }) {
  const raw = new URL(request.url).searchParams.get('url');
  if (!raw) return new Response('Missing url', { status: 400 });

  let target;
  try {
    target = new URL(raw);
  } catch {
    return new Response('Invalid url', { status: 400 });
  }

  // Security: strictly allow only AniList's official HTTPS image CDN
  const okHost =
    target.protocol === 'https:' &&
    (target.hostname === 's4.anilist.co' ||
      target.hostname.endsWith('.anilist.co') ||
      target.hostname === 'img.anili.st');

  if (!okHost) {
    return new Response('Forbidden host', { status: 403 });
  }

  const upstream = await fetch(target.toString(), {
    headers: { 'User-Agent': 'AniDNA-ImageProxy/1.0' }
  });

  if (!upstream.ok) {
    return new Response('Upstream error', { status: upstream.status });
  }

  const headers = new Headers();
  headers.set('Content-Type', upstream.headers.get('Content-Type') || 'image/jpeg');
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Cache-Control', 'public, max-age=86400');

  return new Response(upstream.body, { status: 200, headers });
}
