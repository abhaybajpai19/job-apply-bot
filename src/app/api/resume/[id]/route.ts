import { prisma } from "@/lib/db";

// Behind login (proxy.ts) - resume preview (inline) or download (?download=1)
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const r = await prisma.resume.findUnique({ where: { id } });
  if (!r) return new Response("Not found", { status: 404 });
  const download = new URL(req.url).searchParams.get("download") === "1";
  const safeName = r.fileName.replace(/["\\\r\n]/g, "");
  return new Response(Buffer.from(r.data), {
    headers: {
      "Content-Type": r.mimeType,
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${safeName}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
