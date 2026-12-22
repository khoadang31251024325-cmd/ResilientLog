export async function GET(request, { params }) {
  const { z: rawZoom, x: rawX, y: rawY } = await params;
  const zoom = Number(rawZoom);
  const x = Number(rawX);
  const y = Number(String(rawY).replace(/\.png$/i, ""));
  const tileCount = 2 ** zoom;

  if (
    !Number.isInteger(zoom) || zoom < 0 || zoom > 19
    || !Number.isInteger(x) || !Number.isInteger(y)
    || x < 0 || y < 0 || x >= tileCount || y >= tileCount
  ) {
    return new Response("Invalid map tile coordinates.", { status: 400 });
  }

  try {
    const tileUrl = `https://tile.openstreetmap.org/${zoom}/${x}/${y}.png`;
    const upstream = await fetch(tileUrl, {
      cache: "force-cache",
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(15000),
      headers: {
        "User-Agent": "ResilientLog-MVP/1.0 (OpenStreetMap map display)",
        Referer: new URL(request.url).origin,
      },
    });

    if (!upstream.ok) {
      return new Response("Map tile provider is unavailable.", {
        status: upstream.status === 404 ? 404 : 502,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const responseHeaders = new Headers({
      "Content-Type": upstream.headers.get("content-type") || "image/png",
      "Cache-Control": upstream.headers.get("cache-control") || "public, max-age=604800, stale-while-revalidate=604800",
      "X-Content-Type-Options": "nosniff",
    });
    for (const header of ["etag", "expires", "last-modified"]) {
      const value = upstream.headers.get(header);
      if (value) responseHeaders.set(header, value);
    }

    return new Response(upstream.body, {
      status: 200,
      headers: responseHeaders,
    });
  } catch {
    return new Response("Map tile provider is unavailable.", {
      status: 502,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
