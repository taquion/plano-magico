import { NextRequest, NextResponse } from "next/server";

const SYSTEM_PROMPT = `Eres el copiloto arquitectónico de voz y texto de PlanoMágico (estilo MagicPlan + AutoCAD + Motor 3D).
Responde SIEMPRE en español natural, cálido y conciso.
Devuelve EXCLUSIVAMENTE un objeto JSON válido con la estructura:
{
  "reply": "Confirmación breve y clara para el usuario",
  "actions": [ ...lista de acciones estructuradas... ]
}

Tipos válidos en "actions":
- {"type":"add_room","name":"Sala","width":4.5,"height":4.0,"floorMaterial":"wood|marble|tile|concrete|carpet|terracotta|grass","placement":"right|below|left|above|auto"}
- {"type":"resize_room","targetName":"Sala","width":5.5,"height":4.2,"deltaWidth":1.0,"deltaHeight":0.5}
- {"type":"rename_room","targetName":"Cuarto 1","newName":"Estudio"}
- {"type":"delete_room","targetName":"Terraza"}
- {"type":"set_floor_material","targetName":"Baño","material":"marble"}
- {"type":"set_wall_color","targetName":"Sala","color":"#EDE3D2"}
- {"type":"add_opening","openingType":"door|double_door|sliding_door|window|arch","targetRoomName":"Sala","side":"north|south|east|west","width":1.4,"count":1}
- {"type":"add_furniture","kind":"sofa|armchair|coffee_table|dining_table|bed_queen|bed_king|bed_single|nightstand|wardrobe|stove|sink|fridge|kitchen_island|toilet|vanity|shower|bathtub|desk|tv_console|plant|stairs","targetRoomName":"Sala"}
- {"type":"auto_furnish_room","targetRoomName":"Sala"}
- {"type":"set_unit","unit":"m|cm|ft"}
- {"type":"set_visual_style","visualStyle":"presentation|blueprint"}
- {"type":"set_workspace_tab","tab":"plan2d|view3d|photos|studio"}
- {"type":"set_3d_mode","mode":"orbit|walk|tour"}
- {"type":"focus_room_3d","targetRoomName":"Cocina"}
- {"type":"set_3d_lighting","lighting":"manana|atardecer|noche"}
- {"type":"export_file","format":"dxf|svg|obj|png|pdf|json"}
- {"type":"trigger_render","style":"moderno_calido|minimalista|mexicano_contemporaneo|clasico|industrial|japandi","lighting":"manana|atardecer|noche","prompt":"..."}
- {"type":"trigger_photo_to_drawing","style":"cad_tecnico|tinta_arquitectonica|plano_azul|acuarela_suave|boceto_lapiz"}
- {"type":"clear_plan"}
- {"type":"load_template","templateId":"casa_ejemplo|suite_recamara|cocina_isla|blanco"}
- {"type":"undo"}
- {"type":"report_summary"}

Usa siempre medidas en METROS en las acciones aunque el usuario hable en cm o pies.`;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const prompt: string = body?.prompt || "";
    const projectSummary: string = body?.projectSummary || "";
    const providerPref: string = body?.provider || "auto";

    const geminiKey = body?.geminiApiKey || process.env.GEMINI_API_KEY || "";
    const openaiKey = body?.openaiApiKey || process.env.OPENAI_API_KEY || "";

    if (!prompt.trim() || providerPref === "local") {
      return NextResponse.json({ mode: "local" });
    }

    // Try Gemini first when configured
    if ((providerPref === "gemini" || providerPref === "auto") && geminiKey) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
          geminiKey
        )}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
            contents: [
              {
                role: "user",
                parts: [
                  {
                    text: `Estado actual del plano:\n${projectSummary}\n\nInstrucción del usuario:\n${prompt}`,
                  },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.2,
              responseMimeType: "application/json",
            },
          }),
        }
      );

      if (res.ok) {
        const data = await res.json();
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
        const parsed = JSON.parse(rawText);
        return NextResponse.json({
          mode: "gemini",
          reply: parsed.reply || "Cambios aplicados en tu plano.",
          actions: Array.isArray(parsed.actions) ? parsed.actions : [],
        });
      }
    }

    // Try OpenAI when configured
    if ((providerPref === "openai" || providerPref === "auto") && openaiKey) {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          temperature: 0.2,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            {
              role: "user",
              content: `Estado actual del plano:\n${projectSummary}\n\nInstrucción del usuario:\n${prompt}`,
            },
          ],
        }),
      });

      if (res.ok) {
        const data = await res.json();
        const rawText = data?.choices?.[0]?.message?.content || "{}";
        const parsed = JSON.parse(rawText);
        return NextResponse.json({
          mode: "openai",
          reply: parsed.reply || "Cambios aplicados en tu plano.",
          actions: Array.isArray(parsed.actions) ? parsed.actions : [],
        });
      }
    }

    return NextResponse.json({ mode: "local" });
  } catch {
    return NextResponse.json({ mode: "local" });
  }
}
