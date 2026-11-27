import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const mode: "photo-to-drawing" | "drawing-to-render" = body?.mode || "drawing-to-render";
    const sourceDataUrl: string = body?.sourceDataUrl || "";
    const style: string = body?.style || "";
    const lighting: string = body?.lighting || "manana";
    const prompt: string = body?.prompt || "";
    const providerPref: string = body?.provider || "auto";

    const geminiKey = body?.geminiApiKey || process.env.GEMINI_API_KEY || "";

    if (providerPref === "local" || !geminiKey || !sourceDataUrl.startsWith("data:image/")) {
      return NextResponse.json({ mode: "local" });
    }

    const match = sourceDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (!match) {
      return NextResponse.json({ mode: "local" });
    }
    const mimeType = match[1];
    const base64Data = match[2];

    const instruction =
      mode === "photo-to-drawing"
        ? `Transform this interior/architectural photograph into a crisp, clean architectural drawing in style "${style}". Preserve all proportions, walls, openings, and furniture geometry accurately. ${prompt}`
        : `Transform this architectural floor plan or 3D model view into a photorealistic interior/architectural visualization render in style "${style}" with "${lighting}" lighting. Keep the exact room layout, proportions, and furniture placement. ${prompt}`;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-exp-image-generation:generateContent?key=${encodeURIComponent(
        geminiKey
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: instruction },
                { inlineData: { mimeType, data: base64Data } },
              ],
            },
          ],
          generationConfig: {
            responseModalities: ["TEXT", "IMAGE"],
          },
        }),
      }
    );

    if (res.ok) {
      const data = await res.json();
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const imgPart = parts.find(
        (p: { inlineData?: { data?: string; mimeType?: string } }) => p?.inlineData?.data
      );
      if (imgPart?.inlineData?.data) {
        const outMime = imgPart.inlineData.mimeType || "image/png";
        return NextResponse.json({
          mode: "gemini",
          resultDataUrl: `data:${outMime};base64,${imgPart.inlineData.data}`,
        });
      }
    }

    return NextResponse.json({ mode: "local" });
  } catch {
    return NextResponse.json({ mode: "local" });
  }
}
