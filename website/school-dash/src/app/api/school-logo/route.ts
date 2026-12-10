// The school's logo, served from this site's own origin. The storage bucket sends no CORS headers, so a page cannot
// read the logo's bytes straight from its download link; the PDF makers (invoices, exam timetables) need those bytes
// to embed the logo. Only a branding logo of a school is served, and only with the token of its download link, so
// this opens nothing that the link itself does not already open.
const maxBytes = 2 * 1024 * 1024;
const logoPath = /^schools\/[\w-]{1,128}\/branding\/logo-[a-f0-9-]{36}$/;
const tokenPattern = /^[a-f0-9-]{36}$/;

const fail = (status: number, message: string) => Response.json({ message }, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const path = query.get("path") ?? "", token = query.get("token") ?? "";
  if (!logoPath.test(path) || !tokenPattern.test(token)) return fail(400, "Invalid logo.");
  const bucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  if (!bucket) return fail(503, "Storage is not configured.");
  const useEmulator = process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_EMULATOR === "true";
  const origin = useEmulator ? `http://${process.env.NEXT_PUBLIC_EMULATOR_HOST || "localhost"}:9199` : "https://firebasestorage.googleapis.com";
  try {
    const response = await fetch(`${origin}/v0/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(path)}?alt=media&token=${token}`,
      { cache: "no-store", redirect: "error", signal: AbortSignal.any([request.signal, AbortSignal.timeout(12_000)]) });
    if (response.status === 403 || response.status === 404) return fail(404, "This logo could not be found.");
    if (!response.ok) return fail(502, "Storage could not load the logo.");
    const mime = response.headers.get("content-type")?.split(";")[0].trim() ?? "";
    if (mime !== "image/png" && mime !== "image/jpeg") return fail(415, "The logo must be a PNG or JPEG image.");
    const bytes = await response.arrayBuffer();
    if (!bytes.byteLength || bytes.byteLength > maxBytes) return fail(413, "The logo must be smaller than 2 MB.");
    return new Response(bytes, { headers: { "Content-Type": mime, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" } });
  } catch { return fail(502, "Storage could not load the logo."); }
}
