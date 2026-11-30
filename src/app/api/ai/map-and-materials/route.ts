import { NextRequest, NextResponse } from "next/server";

const MAP_AND_MATERIALS_PROMPT = `Eres un arquitecto y diseñador de interiores experto. Analiza estas fotografías y/o fotogramas de video de un inmueble.
Debes hacer DOS cosas en un solo JSON válido:
1. Reconstruir el MAPA arquitectónico contiguo en metros (rooms, openings, furniture) sin traslapar cuartos.
2. Analizar los MATERIALES Y ACABADOS REALES visibles en cada espacio (piso, color/acabado de muro, techo/plafón, carpintería de marcos y color de acento) para aplicarlos al plano 2D y al motor 3D.

Devuelve EXCLUSIVAMENTE JSON con esta forma:
{
  "summary": "Resumen en español del mapa reconstruido y acabados detectados",
  "rooms": [
    {
      "name": "Sala",
      "x": 0,
      "y": 0,
      "width": 4.4,
      "height": 3.8,
      "floorMaterial": "wood|marble|tile|concrete|carpet|terracotta|grass",
      "floorTint": "#DFCBB1",
      "floorFinishLabel": "Duela Madera Encino Natural",
      "wallColor": "#F2EAE0",
      "wallFinish": "yeso_liso|chukum_estuco|azulejo|concreto_aparente|ladrillo|madera_lambrin",
      "ceilingColor": "#FBF9F5",
      "ceilingFinish": "yeso_blanco|vigas_madera|concreto|plafon",
      "trimMaterial": "madera_natural|aluminio_negro|aluminio_blanco|herreria",
      "trimColor": "#8C633E",
      "accentColor": "#C26A47"
    }
  ],
  "openings": [
    { "type": "door|double_door|sliding_door|window|arch", "x": 2.2, "y": 0, "width": 1.6, "rotation": 0 }
  ],
  "furniture": [
    { "kind": "sofa|armchair|coffee_table|dining_table|bed_queen|bed_single|stove|sink|fridge|toilet|vanity|shower|desk|plant", "label": "Sofá", "x": 2.2, "y": 1.8, "width": 2.0, "depth": 0.9, "rotation": 0, "color": "#C9B9A6" }
  ]
}`;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const items: Array<{ roomLabel?: string; dataUrl?: string }> = Array.isArray(body?.items)
      ? body.items.slice(0, 8)
      : [];
    const referenceMeters: number | undefined = body?.referenceMeters;
    const providerPref: string = body?.provider || "auto";
    const geminiKey = body?.geminiApiKey || process.env.GEMINI_API_KEY || "";

    if (providerPref === "local" || !geminiKey || items.length === 0) {
      return NextResponse.json({ mode: "local" });
    }

    const parts: Array<Record<string, unknown>> = [
      {
        text: `${MAP_AND_MATERIALS_PROMPT}\nEtiquetas de espacios provistas por el usuario: ${items
          .map((it, i) => `#${i + 1} ${it.roomLabel || "Espacio"}`)
          .join(", ")}.${
          referenceMeters ? ` Escala de referencia: pared principal ≈ ${referenceMeters} m.` : ""
        }`,
      },
    ];

    for (const item of items) {
      const m = (item.dataUrl || "").match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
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
          summary: parsed.summary || "Mapa y acabados generados con Gemini Vision.",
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
