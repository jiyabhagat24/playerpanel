import { ImageResponse } from "next/og";

export const runtime = "edge";

// PNG app icon (home screen, notifications): the red club with a white 7 on the panel's dark felt.
export async function GET(_req: Request, { params }: { params: { size: string } }) {
  const s = Math.min(512, Math.max(48, Number(params.size) || 192));
  return new ImageResponse(
    (
      <div style={{ width: s, height: s, display: "flex", alignItems: "center", justifyContent: "center", background: "#06110d" }}>
        <svg width={s * 0.78} height={s * 0.78} viewBox="0 0 128 128">
          <circle cx="64" cy="40" r="22" fill="#ed1c24" /><circle cx="40" cy="72" r="22" fill="#ed1c24" /><circle cx="88" cy="72" r="22" fill="#ed1c24" />
          <path d="M64 66 Q65 100 51 122 H77 Q63 100 64 66 Z" fill="#ed1c24" />
          <path d="M51 52 H77 L62 86" fill="none" stroke="#ffffff" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    ),
    { width: s, height: s, headers: { "Cache-Control": "public, max-age=604800, immutable" } },
  );
}
