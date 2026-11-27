import { NextRequest, NextResponse } from "next/server";

const VIDEO_PLAN_PROMPT = `Eres un arquitecto experto analizando fotogramas secuenciales de un video de recorrido por un inmueble.
Devuelve EXCLUSIVAMENTE JSON válido con esta estructura:
{
  "summary": "Resumen breve en español de los espacios detectados y medidas estimadas",
  "rooms": [
    {
      "name": "Sala",
      "x": 0,
      "y": 0,
      "width": 4.2,
      "height": 3.6,
      "floorMaterial": "wood|marble|tile|concrete|carpet|terracotta|grass",
      "wallColor": "#F7F4EE"
    }
  ],
  "openings": [
    { "type": "door|double_door|sliding_door|window|arch", "x": 2.1, "y": 0, "width": 1.4, "rotation": 0 }
  ],
  "furniture": [
    { "kind": "sofa|armchair|coffee_table|dining_table|bed_queen|bed_single|stove|sink|fridge|toilet|vanity|shower|desk|plant", "label": "Sofá", "x": 2.1, "y": 1.8, "width": 2.0, "depth": 0.9, "rotation": 0 }
  ]
}
Usa coordenadas en METROS contiguas sin traslapar habitaciones.`;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const frames: string[] = Array.isArray(body?.frames) ? body.frames.slice(0, 6) : [];
    const referenceMeters: number | undefined = body?.referenceLengthMeters;
    const providerPref: string = body?.provider || "auto";
    const geminiKey = body?.geminiApiKey || process.env.GEMINI_API_KEY || "";

    if (providerPref === "local" || !geminiKey || frames.length === 0) {
      return NextResponse.json({ mode: "local" });
    }

    const parts: Array<Record<string, unknown>> = [
      {
        text: `${VIDEO_PLAN_PROMPT}\n${
          referenceMeters
            ? `Referencia de escala dada por el usuario: pared principal aproximada de ${referenceMeters} metros.`
            : "Estima medidas arquitectónicas realistas en metros."
        }`,
      },
    ];

    for (const dataUrl of frames) {
      const m = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (m) {
        parts.push({ inlineData: { mimeType: m[1], data: m[2] } });
      }
    }

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
        geminiKey
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts }],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: "application/json",
          },
        }),
      }
    );

    if (res.ok) {
      const data = await res.json();
      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.rooms) && parsed.rooms.length > 0) {
        return NextResponse.json({
          mode: "gemini",
          summary: parsed.summary || "Plano reconstruido desde los fotogramas del video con Gemini Vision.",
          rooms: parsed.rooms,
          openings: Array.isArray(parsed.openings) ? parsed.openings : [],
          furniture: Array.isArray(parsed.furniture) ? parsed.furniture : [],
        });
      }
    }

    return NextResponse.json({ mode: "local" });
  } catch {
    return NextResponse.json({ mode: "local" });
  }
}
