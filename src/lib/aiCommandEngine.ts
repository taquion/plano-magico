import {
  DrawingStyle,
  FloorMaterial,
  FloorPlanProject,
  FurnitureKind,
  LightingPreset,
  OpeningType,
  PlanAction,
  RenderStyle,
  Room,
} from "@/types/plan";
import { computeProjectMetrics, formatArea, formatLength, makeId } from "@/lib/units";
import { FLOOR_MATERIALS, FURNITURE_CATALOG, PROJECT_TEMPLATES } from "@/lib/templates";

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function findRoomByText(project: FloorPlanProject, text: string): Room | undefined {
  const norm = normalize(text);
  // Exact or substring match
  return project.rooms.find((r) => {
    const rn = normalize(r.name);
    return norm.includes(rn) || rn.includes(norm);
  });
}

function extractDimensions(text: string): { w?: number; h?: number } {
  const clean = text.replace(/,/g, ".");
  // Matches patterns like "4.5 por 3.2 metros", "5x4", "400 x 350 cm"
  const pair = clean.match(/(\d+(?:\.\d+)?)\s*(cm|m|metros|ft|pies)?\s*(?:por|x|×)\s*(\d+(?:\.\d+)?)\s*(cm|m|metros|ft|pies)?/i);
  if (pair) {
    let w = parseFloat(pair[1]);
    let h = parseFloat(pair[3]);
    const u1 = pair[2]?.toLowerCase() || pair[4]?.toLowerCase() || "m";
    const u2 = pair[4]?.toLowerCase() || pair[2]?.toLowerCase() || "m";
    if (u1 === "cm") w /= 100;
    if (u1 === "ft" || u1 === "pies") w /= 3.28084;
    if (u2 === "cm") h /= 100;
    if (u2 === "ft" || u2 === "pies") h /= 3.28084;
    return { w: Math.max(0.8, Math.min(30, w)), h: Math.max(0.8, Math.min(30, h)) };
  }

  const single = clean.match(/(\d+(?:\.\d+)?)\s*(cm|m|metros|metro|ft|pies)/i);
  if (single) {
    let v = parseFloat(single[1]);
    const u = single[2].toLowerCase();
    if (u === "cm") v /= 100;
    if (u === "ft" || u === "pies") v /= 3.28084;
    return { w: Math.max(0.4, Math.min(30, v)) };
  }
  return {};
}

function detectRoomName(norm: string): string {
  const candidates: Array<[RegExp, string]> = [
    [/recamara principal|habitacion principal|cuarto principal/, "Recámara Principal"],
    [/recamara|habitacion|dormitorio|cuarto/, "Recámara"],
    [/sala comedor|estancia/, "Sala Comedor"],
    [/sala|living/, "Sala"],
    [/comedor/, "Comedor"],
    [/cocina/, "Cocina"],
    [/bano|sanitario|aseo/, "Baño"],
    [/estudio|oficina|despacho/, "Estudio"],
    [/terraza|patio|balcon/, "Terraza"],
    [/jardin/, "Jardín"],
    [/vestidor|closet/, "Vestidor"],
    [/lavanderia|cuarto de lavado/, "Lavandería"],
    [/cochera|garaje|estacionamiento/, "Cochera"],
    [/pasillo|recibidor|vestibulo/, "Recibidor"],
  ];
  for (const [re, label] of candidates) {
    if (re.test(norm)) return label;
  }
  return "Espacio Nuevo";
}

function detectFloorMaterial(norm: string): FloorMaterial | null {
  if (/madera|duela|encino|parota|roble|laminado/.test(norm)) return "wood";
  if (/marmol/.test(norm)) return "marble";
  if (/ceramica|loseta|porcelanato|azulejo|piso blanco/.test(norm)) return "tile";
  if (/concreto|cemento|microcemento/.test(norm)) return "concrete";
  if (/alfombra|tapete/.test(norm)) return "carpet";
  if (/barro|terracota|ladrillo/.test(norm)) return "terracotta";
  if (/pasto|cesped|jardin/.test(norm)) return "grass";
  return null;
}

function detectWallColor(norm: string): string | null {
  if (/blanco/.test(norm)) return "#F7F4EE";
  if (/crema|beige|arena/.test(norm)) return "#EDE3D2";
  if (/gris|piedra/.test(norm)) return "#D7D4CE";
  if (/terracota|coral|naranja|barro/.test(norm)) return "#D9A991";
  if (/verde|salvia/.test(norm)) return "#C6D3C3";
  if (/azul|celeste/.test(norm)) return "#C8D6DE";
  return null;
}

function detectFurnitureKinds(norm: string): FurnitureKind[] {
  const found: FurnitureKind[] = [];
  const rules: Array<[RegExp, FurnitureKind]> = [
    [/sofa|sillon grande|sala/, "sofa"],
    [/sillon|butaca/, "armchair"],
    [/mesa de centro|mesita/, "coffee_table"],
    [/comedor|mesa de comedor/, "dining_table"],
    [/isla/, "kitchen_island"],
    [/estufa|parrilla/, "stove"],
    [/tarja|fregadero/, "sink"],
    [/refri|refrigerador|nevera/, "fridge"],
    [/cama king/, "bed_king"],
    [/cama individual|cama chica/, "bed_single"],
    [/cama matrimonial|cama queen|\bcama\b/, "bed_queen"],
    [/buro|mesita de noche/, "nightstand"],
    [/closet|ropero|armario/, "wardrobe"],
    [/inodoro|\bwc\b|taza de bano/, "toilet"],
    [/lavabo|tocador/, "vanity"],
    [/regadera|ducha/, "shower"],
    [/tina|banera/, "bathtub"],
    [/escritorio/, "desk"],
    [/tele|\btv\b|consola/, "tv_console"],
    [/planta|maceta|olivo|arbol/, "plant"],
    [/escalera/, "stairs"],
  ];
  for (const [re, kind] of rules) {
    if (re.test(norm)) {
      if (kind === "sofa" && norm.includes("sala") && !norm.includes("sofa") && !norm.includes("mueble")) {
        continue;
      }
      found.push(kind);
    }
  }
  return Array.from(new Set(found));
}

export interface ParsedCommandResult {
  reply: string;
  actions: PlanAction[];
}

export function parseLocalSpanishCommand(
  rawPrompt: string,
  project: FloorPlanProject
): ParsedCommandResult {
  const norm = normalize(rawPrompt);
  const actions: PlanAction[] = [];

  // 1. Undo
  if (/^(deshacer|deshaz|regresa|vuelve atras|undo)/.test(norm)) {
    return {
      reply: "Listo, deshice el último cambio en el plano.",
      actions: [{ type: "undo" }],
    };
  }

  // 2. Exports via Voice/Text
  if (/exporta|descarga|guarda/.test(norm)) {
    if (/dxf|autocad|cad/.test(norm)) {
      return {
        reply: "Exportando tu plano arquitectónico editable en formato AutoCAD (.dxf) con capas de muros, puertas, ventanas y cotas.",
        actions: [{ type: "export_file", format: "dxf" }],
      };
    }
    if (/svg|vector/.test(norm)) {
      return {
        reply: "Descargando tu plano arquitectónico vectorial en formato SVG.",
        actions: [{ type: "export_file", format: "svg" }],
      };
    }
    if (/obj|3d|blender|sketchup/.test(norm)) {
      return {
        reply: "Exportando el modelo 3D completo en formato .OBJ para software 3D.",
        actions: [{ type: "export_file", format: "obj" }],
      };
    }
    if (/pdf|imprim/.test(norm)) {
      return {
        reply: "Abriendo la lámina arquitectónica lista para guardar en PDF o imprimir.",
        actions: [{ type: "export_file", format: "pdf" }],
      };
    }
  }

  // 3. 3D Game Engine & Virtual Tour voice commands
  if (/tour|recorrido|paseo|camina|caminar|primera persona|fps|videojuego|motor 3d|vista 3d|\b3d\b/.test(norm)) {
    actions.push({ type: "set_workspace_tab", tab: "view3d" });
    if (/tour|recorrido|paseo/.test(norm)) {
      actions.push({ type: "set_3d_mode", mode: "tour" });
      return {
        reply: "Iniciando el Tour 3D cinematográfico por todos los espacios de tu plano.",
        actions,
      };
    }
    if (/camina|caminar|primera persona|fps|entrar/.test(norm)) {
      actions.push({ type: "set_3d_mode", mode: "walk" });
      return {
        reply: "Activé el modo Caminar en Primera Persona en el motor 3D. Puedes moverte con WASD, flechas o los controles en pantalla.",
        actions,
      };
    }
    actions.push({ type: "set_3d_mode", mode: "orbit" });
    return {
      reply: "Abrí el motor 3D interactivo para que explores tu proyecto en volumen real.",
      actions,
    };
  }

  if (/llevame a|ir a la|ir al|enfoca|muestrame la|muestrame el/.test(norm)) {
    const target = findRoomByText(project, norm);
    if (target) {
      return {
        reply: `Llevando la cámara 3D directamente a ${target.name}.`,
        actions: [
          { type: "set_workspace_tab", tab: "view3d" },
          { type: "focus_room_3d", targetRoomName: target.name },
        ],
      };
    }
  }

  if (/luz|iluminacion|atardecer|noche|manana|dia/.test(norm) && !/render/.test(norm)) {
    let lighting: LightingPreset = "manana";
    if (/atardecer|tarde|dorad/.test(norm)) lighting = "atardecer";
    else if (/noche|nocturn|lampara/.test(norm)) lighting = "noche";
    return {
      reply: `Cambiando la iluminación del motor 3D a modo ${lighting === "manana" ? "Mañana Soleada" : lighting === "atardecer" ? "Atardecer Dorado" : "Noche con Lámparas"}.`,
      actions: [
        { type: "set_workspace_tab", tab: "view3d" },
        { type: "set_3d_lighting", lighting },
      ],
    };
  }

  // 4. Units & Visual Style
  if (/centimetro|\bcm\b/.test(norm) && /unidad|cambia|pon|muestra|medida/.test(norm)) {
    return {
      reply: "Cambié todas las cotas y medidas del plano a centímetros (cm).",
      actions: [{ type: "set_unit", unit: "cm" }],
    };
  }
  if (/pies|\bft\b|pulgada/.test(norm) && /unidad|cambia|pon|muestra|medida/.test(norm)) {
    return {
      reply: "Cambié todas las medidas del plano a pies y pulgadas (ft).",
      actions: [{ type: "set_unit", unit: "ft" }],
    };
  }
  if (/metros|\bm\b/.test(norm) && /unidad|cambia|pon|muestra/.test(norm) && !/por|x|agrega|crea/.test(norm)) {
    return {
      reply: "Cambié todas las medidas del plano a metros (m).",
      actions: [{ type: "set_unit", unit: "m" }],
    };
  }

  if (/plano tecnico|vista cad|autocad|blanco y negro|tecnico/.test(norm)) {
    return {
      reply: "Activé el estilo de Plano Arquitectónico Técnico (CAD) con muros y cotas de precisión.",
      actions: [
        { type: "set_workspace_tab", tab: "plan2d" },
        { type: "set_visual_style", visualStyle: "blueprint" },
      ],
    };
  }

  if (/vista color|presentacion|colores/.test(norm)) {
    return {
      reply: "Cambié el plano a vista de Presentación con acabados de pisos y colores.",
      actions: [
        { type: "set_workspace_tab", tab: "plan2d" },
        { type: "set_visual_style", visualStyle: "presentation" },
      ],
    };
  }

  // 5. Photos + Video -> Map & Materials & Video -> Render voice commands
  if (
    /video a plano|video.*plano|escanea.*video|video a render|video.*render|estudio de video|mapa.*foto|foto.*mapa|analiza.*material|analisis.*material|acabados|\bvideo\b/.test(
      norm
    )
  ) {
    const isRender = /render/.test(norm);
    return {
      reply: isRender
        ? "Abriendo Mapa y Video AI en modo Video → Render para transformar tu recorrido en tiempo real."
        : "Abriendo Mapa y Video AI: agrega tus fotos y/o videos para construir el mapa completo y aplicar los materiales detectados a cada acabado (piso, muros, plafón y carpintería).",
      actions: [{ type: "set_workspace_tab", tab: "video" }],
    };
  }

  // 5b. Computational Engineering, Loads & Verification voice commands
  if (
    /ingenieria|muros de carga|bajada de cargas|cargas|comprobacion|calculo estructural|castillos|zapata|cuantificacion/.test(
      norm
    )
  ) {
    return {
      reply:
        "Abriendo Ingeniería Computacional: aquí puedes ver los muros de carga deduplicados, áreas tributarias a 45°, cargas lineales en kg/m (NTC-CDMX), castillos y cuantificación de obra negra.",
      actions: [{ type: "set_workspace_tab", tab: "engineering" }],
    };
  }

  // 6. Render & Photo-to-Drawing
  if (/render|renderiza|fotorrealista/.test(norm)) {
    let style: RenderStyle = "moderno_calido";
    if (/mexican|chukum|parota/.test(norm)) style = "mexicano_contemporaneo";
    else if (/minimal|escandinav/.test(norm)) style = "minimalista";
    else if (/clasic|elegant/.test(norm)) style = "clasico";
    else if (/industrial|loft/.test(norm)) style = "industrial";
    else if (/japandi|zen/.test(norm)) style = "japandi";

    let lighting: LightingPreset = "manana";
    if (/atardecer|tarde/.test(norm)) lighting = "atardecer";
    if (/noche/.test(norm)) lighting = "noche";

    return {
      reply: "Abriendo el Estudio AI y generando el render arquitectónico con el estilo que pediste.",
      actions: [
        { type: "set_workspace_tab", tab: "studio" },
        { type: "trigger_render", style, lighting, prompt: rawPrompt },
      ],
    };
  }

  if (/foto a dibujo|convierte.*dibujo|convierte.*plano|dibujo arquitectonico|plano azul|blueprint/.test(norm)) {
    let style: DrawingStyle = "cad_tecnico";
    if (/azul|blueprint/.test(norm)) style = "plano_azul";
    else if (/tinta|estilografo/.test(norm)) style = "tinta_arquitectonica";
    else if (/acuarela/.test(norm)) style = "acuarela_suave";
    else if (/lapiz|boceto/.test(norm)) style = "boceto_lapiz";
    return {
      reply: "Abriendo el conversor Fotografía → Dibujo Arquitectónico con el estilo solicitado.",
      actions: [
        { type: "set_workspace_tab", tab: "studio" },
        { type: "trigger_photo_to_drawing", style },
      ],
    };
  }

  // 6. Area & Summary queries
  if (/cuantos metros|area total|calcula|resumen|medidas totales|cuanto mide todo/.test(norm)) {
    const metrics = computeProjectMetrics(project);
    const list = metrics.roomsBreakdown
      .map((r) => `• ${r.name}: ${formatLength(r.width, project.unit)} × ${formatLength(r.height, project.unit)} = ${formatArea(r.areaM2, project.unit)}`)
      .join("\n");
    return {
      reply: `Tu plano tiene un área total de ${formatArea(metrics.totalAreaM2, project.unit)} distribuida en ${metrics.roomCount} espacios:\n${list || "(Todavía no hay habitaciones dibujadas)"}`,
      actions: [{ type: "report_summary" }],
    };
  }

  // 7. Templates & Clear
  if (/limpia el plano|borra todo|empieza de cero|lienzo en blanco/.test(norm)) {
    return {
      reply: "Limpié el lienzo para que empieces un plano nuevo desde cero.",
      actions: [{ type: "clear_plan" }],
    };
  }

  if (/disena un departamento|crea un departamento|casa ejemplo|casa completa|crea una casa/.test(norm)) {
    return {
      reply: "Listo, cargué una distribución arquitectónica completa con sala, comedor, cocina, recámara, baño y terraza. Puedes pedirme cambiar cualquier medida.",
      actions: [{ type: "load_template", templateId: "casa_ejemplo" }],
    };
  }

  if (/disena una cocina|cocina con isla/.test(norm)) {
    return {
      reply: "Creé un diseño de cocina integral con isla y comedor integrado.",
      actions: [{ type: "load_template", templateId: "cocina_isla" }],
    };
  }

  // 8. Auto-furnish
  if (/amuebla|equipa|decora/.test(norm)) {
    const target = findRoomByText(project, norm);
    return {
      reply: target
        ? `Amueblando ${target.name} automáticamente con medidas proporcionales.`
        : "Amueblando los espacios del plano automáticamente.",
      actions: [{ type: "auto_furnish_room", targetRoomName: target?.name }],
    };
  }

  // 9. Delete / Remove
  if (/borra|elimina|quita/.test(norm)) {
    if (/ultimo|reciente/.test(norm)) {
      return {
        reply: "Eliminé el último elemento agregado.",
        actions: [{ type: "remove_last" }],
      };
    }
    const target = findRoomByText(project, norm);
    if (target) {
      return {
        reply: `Eliminé ${target.name} del plano.`,
        actions: [{ type: "delete_room", targetName: target.name }],
      };
    }
  }

  // 10. Rename room
  const renameMatch = rawPrompt.match(/renombra\s+(.+?)\s+(?:a|como)\s+(.+)/i);
  if (renameMatch) {
    return {
      reply: `Renombré el espacio a "${renameMatch[2].trim()}".`,
      actions: [
        {
          type: "rename_room",
          targetName: renameMatch[1].trim(),
          newName: renameMatch[2].trim(),
        },
      ],
    };
  }

  // 11. Change floor material or wall color
  const floorMat = detectFloorMaterial(norm);
  if (floorMat && /piso|suelo|acabado|cambia|pon/.test(norm) && !/crea una|agrega una/.test(norm)) {
    const target = findRoomByText(project, norm);
    return {
      reply: `Apliqué piso de ${FLOOR_MATERIALS[floorMat].label}${target ? ` en ${target.name}` : " en todo el plano"}.`,
      actions: [{ type: "set_floor_material", targetName: target?.name, material: floorMat }],
    };
  }

  const wallColor = detectWallColor(norm);
  if (wallColor && /color|pared|muro|pinta/.test(norm)) {
    const target = findRoomByText(project, norm);
    return {
      reply: `Actualicé el color de los muros${target ? ` de ${target.name}` : " del proyecto"}.`,
      actions: [{ type: "set_wall_color", targetName: target?.name, color: wallColor }],
    };
  }

  // 12. Resize existing room
  if (/cambia|haz|ajusta|agranda|amplia|reduce|achica|aumenta|modifica/.test(norm) && !/agrega|anade|crea|nueva|nuevo/.test(norm)) {
    const target = findRoomByText(project, norm) || project.rooms[0];
    if (target) {
      const dims = extractDimensions(rawPrompt);
      if (/mas anch|aumenta.*anch/.test(norm) && dims.w) {
        return {
          reply: `Amplié el ancho de ${target.name} en ${formatLength(dims.w, project.unit)}.`,
          actions: [{ type: "resize_room", targetName: target.name, deltaWidth: dims.w }],
        };
      }
      if (/mas larg|mas alt|aumenta.*larg/.test(norm) && dims.w) {
        return {
          reply: `Amplié el largo de ${target.name} en ${formatLength(dims.w, project.unit)}.`,
          actions: [{ type: "resize_room", targetName: target.name, deltaHeight: dims.w }],
        };
      }
      if (dims.w && dims.h) {
        return {
          reply: `Actualicé las medidas de ${target.name} a ${formatLength(dims.w, project.unit)} × ${formatLength(dims.h, project.unit)}.`,
          actions: [{ type: "resize_room", targetName: target.name, width: dims.w, height: dims.h }],
        };
      }
      if (dims.w) {
        const isHeight = /largo|profund|fondo|alto/.test(norm);
        return {
          reply: `Actualicé ${isHeight ? "el largo" : "el ancho"} de ${target.name} a ${formatLength(dims.w, project.unit)}.`,
          actions: [
            {
              type: "resize_room",
              targetName: target.name,
              ...(isHeight ? { height: dims.w } : { width: dims.w }),
            },
          ],
        };
      }
    }
  }

  // 13. Add Doors / Windows / Arches
  if (/puerta|ventana|ventanal|arco/.test(norm)) {
    const target = findRoomByText(project, norm);
    let openingType: OpeningType = "door";
    if (/ventana|ventanal/.test(norm)) openingType = "window";
    else if (/corrediz/.test(norm)) openingType = "sliding_door";
    else if (/doble/.test(norm)) openingType = "double_door";
    else if (/arco|paso/.test(norm)) openingType = "arch";

    let side: "north" | "south" | "east" | "west" = "south";
    if (/norte|arriba|superior/.test(norm)) side = "north";
    else if (/sur|abajo|inferior/.test(norm)) side = "south";
    else if (/este|derecha/.test(norm)) side = "east";
    else if (/oeste|izquierda/.test(norm)) side = "west";
    else if (openingType === "window") side = "north";

    const countMatch = norm.match(/\b(dos|2|tres|3)\b/);
    const count = countMatch ? (countMatch[1] === "dos" || countMatch[1] === "2" ? 2 : 3) : 1;
    const dims = extractDimensions(rawPrompt);

    return {
      reply: `Agregué ${count > 1 ? count : "una"} ${openingType === "window" ? "ventana(s)" : openingType === "arch" ? "arco" : "puerta(s)"}${target ? ` en ${target.name}` : ""}.`,
      actions: [
        {
          type: "add_opening",
          openingType,
          targetRoomName: target?.name,
          side,
          width: dims.w,
          count,
        },
      ],
    };
  }

  // 14. Add Furniture
  const furnKinds = detectFurnitureKinds(norm);
  if (furnKinds.length > 0 && /pon|agrega|anade|coloca|mete|incluye/.test(norm)) {
    const target = findRoomByText(project, norm);
    for (const kind of furnKinds) {
      actions.push({ type: "add_furniture", kind, targetRoomName: target?.name });
    }
    const labels = furnKinds
      .map((k) => FURNITURE_CATALOG.find((c) => c.kind === k)?.label || k)
      .join(", ");
    return {
      reply: `Colocando ${labels}${target ? ` en ${target.name}` : " en el plano"}.`,
      actions,
    };
  }

  // 15. Add Room (default action when dimensions or room type mentioned)
  const dims = extractDimensions(rawPrompt);
  if (
    /crea|agrega|anade|dibuja|haz|pon|nueva|nuevo/.test(norm) ||
    (dims.w && dims.h)
  ) {
    const name = detectRoomName(norm);
    const width = dims.w ?? (name === "Baño" ? 2.4 : name === "Cocina" ? 3.4 : 4.2);
    const height = dims.h ?? dims.w ?? (name === "Baño" ? 2.6 : 3.6);
    let placement: "right" | "below" | "left" | "above" | "auto" = "auto";
    if (/derecha|al lado/.test(norm)) placement = "right";
    else if (/abajo|debajo|sur/.test(norm)) placement = "below";
    else if (/izquierda/.test(norm)) placement = "left";
    else if (/arriba|encima|norte/.test(norm)) placement = "above";

    const defaultFloor: FloorMaterial =
      floorMat ||
      (name === "Baño"
        ? "marble"
        : name === "Cocina"
        ? "tile"
        : name === "Terraza"
        ? "terracotta"
        : name === "Jardín"
        ? "grass"
        : "wood");

    return {
      reply: `Agregué "${name}" de ${formatLength(width, project.unit)} × ${formatLength(height, project.unit)} (${formatArea(width * height, project.unit)}) al plano arquitectónico y al modelo 3D.`,
      actions: [
        {
          type: "add_room",
          name,
          width,
          height,
          floorMaterial: defaultFloor,
          wallColor: wallColor || "#F7F4EE",
          placement,
        },
      ],
    };
  }

  return {
    reply:
      'Puedo ayudarte con comandos de voz o texto como:\n• "Agrega una recámara de 4 por 3.5 metros"\n• "Cambia la sala a 5.5 por 4 metros"\n• "Pon una puerta doble y dos ventanas en la sala"\n• "Amuebla la cocina" o "Cambia el piso del baño a mármol"\n• "Empieza el tour 3D" o "Modo caminar"\n• "Exporta en AutoCAD DXF" o "Genera un render moderno cálido"',
    actions: [],
  };
}

function autoFurnishItems(room: Room) {
  const n = normalize(room.name);
  const items: Array<{ kind: FurnitureKind; rx: number; ry: number; rot?: number }> = [];
  if (/sala|estancia/.test(n)) {
    items.push(
      { kind: "sofa", rx: 0.5, ry: 0.3, rot: 0 },
      { kind: "coffee_table", rx: 0.5, ry: 0.62, rot: 0 },
      { kind: "plant", rx: 0.16, ry: 0.2, rot: 0 }
    );
  } else if (/comedor/.test(n)) {
    items.push({ kind: "dining_table", rx: 0.5, ry: 0.5, rot: 0 });
  } else if (/cocina/.test(n)) {
    items.push(
      { kind: "stove", rx: 0.82, ry: 0.25, rot: 90 },
      { kind: "sink", rx: 0.82, ry: 0.55, rot: 90 },
      { kind: "fridge", rx: 0.82, ry: 0.82, rot: 90 }
    );
  } else if (/recamara|habitacion|dormitorio|cuarto/.test(n)) {
    items.push(
      { kind: "bed_queen", rx: 0.45, ry: 0.5, rot: 0 },
      { kind: "nightstand", rx: 0.16, ry: 0.35, rot: 0 },
      { kind: "wardrobe", rx: 0.86, ry: 0.5, rot: 90 }
    );
  } else if (/bano/.test(n)) {
    items.push(
      { kind: "shower", rx: 0.72, ry: 0.28, rot: 0 },
      { kind: "vanity", rx: 0.26, ry: 0.42, rot: 90 },
      { kind: "toilet", rx: 0.28, ry: 0.78, rot: 0 }
    );
  } else if (/estudio|oficina/.test(n)) {
    items.push(
      { kind: "desk", rx: 0.5, ry: 0.32, rot: 0 },
      { kind: "armchair", rx: 0.5, ry: 0.68, rot: 0 },
      { kind: "plant", rx: 0.18, ry: 0.22, rot: 0 }
    );
  } else {
    items.push({ kind: "plant", rx: 0.22, ry: 0.22, rot: 0 });
  }

  return items.map((entry) => {
    const spec = FURNITURE_CATALOG.find((c) => c.kind === entry.kind) || FURNITURE_CATALOG[0];
    return {
      id: makeId("furn"),
      kind: spec.kind,
      label: spec.label,
      x: Number((room.x + room.width * entry.rx).toFixed(2)),
      y: Number((room.y + room.height * entry.ry).toFixed(2)),
      width: Math.min(spec.width, Math.max(0.45, room.width - 0.5)),
      depth: Math.min(spec.depth, Math.max(0.45, room.height - 0.5)),
      rotation: entry.rot || 0,
      color: spec.color,
    };
  });
}

export function applyPlanActions(
  project: FloorPlanProject,
  actions: PlanAction[]
): { nextProject: FloorPlanProject; summaries: string[] } {
  let next: FloorPlanProject = {
    ...project,
    rooms: [...project.rooms],
    walls: [...project.walls],
    openings: [...project.openings],
    furniture: [...project.furniture],
    measurements: [...project.measurements],
    updatedAt: new Date().toISOString(),
  };
  const summaries: string[] = [];

  for (const action of actions) {
    switch (action.type) {
      case "add_room": {
        let x = 0;
        let y = 0;
        if (next.rooms.length > 0) {
          const anchor =
            (action.relativeTo && findRoomByText(next, action.relativeTo)) ||
            next.rooms[next.rooms.length - 1];
          if (action.placement === "below") {
            x = anchor.x;
            y = anchor.y + anchor.height;
          } else if (action.placement === "left") {
            x = anchor.x - action.width;
            y = anchor.y;
          } else if (action.placement === "above") {
            x = anchor.x;
            y = anchor.y - action.height;
          } else {
            // Smart right/next-row placement
            const maxX = Math.max(...next.rooms.map((r) => r.x + r.width));
            if (maxX + action.width <= 14) {
              x = anchor.x + anchor.width;
              y = anchor.y;
            } else {
              const maxY = Math.max(...next.rooms.map((r) => r.y + r.height));
              x = 0;
              y = maxY;
            }
          }
        }
        const room: Room = {
          id: makeId("room"),
          name: action.name,
          x: Number(x.toFixed(2)),
          y: Number(y.toFixed(2)),
          width: Number(action.width.toFixed(2)),
          height: Number(action.height.toFixed(2)),
          wallThickness: 0.16,
          ceilingHeight: next.defaultCeilingHeight,
          floorMaterial: action.floorMaterial || "wood",
          wallColor: action.wallColor || "#F7F4EE",
        };
        next.rooms.push(room);
        summaries.push(`+ ${room.name} (${formatLength(room.width, next.unit)} × ${formatLength(room.height, next.unit)})`);
        break;
      }

      case "resize_room": {
        const target =
          (action.targetName && findRoomByText(next, action.targetName)) ||
          next.rooms[0];
        if (target) {
          next.rooms = next.rooms.map((r) => {
            if (r.id !== target.id) return r;
            const w = action.width ?? (action.deltaWidth ? r.width + action.deltaWidth : r.width);
            const h = action.height ?? (action.deltaHeight ? r.height + action.deltaHeight : r.height);
            return {
              ...r,
              width: Number(Math.max(1.0, w).toFixed(2)),
              height: Number(Math.max(1.0, h).toFixed(2)),
            };
          });
          const updated = next.rooms.find((r) => r.id === target.id)!;
          summaries.push(`↔ ${updated.name}: ${formatLength(updated.width, next.unit)} × ${formatLength(updated.height, next.unit)}`);
        }
        break;
      }

      case "rename_room": {
        const target =
          (action.targetName && findRoomByText(next, action.targetName)) ||
          next.rooms[next.rooms.length - 1];
        if (target) {
          next.rooms = next.rooms.map((r) =>
            r.id === target.id ? { ...r, name: action.newName } : r
          );
          summaries.push(`✎ Renombrado a ${action.newName}`);
        }
        break;
      }

      case "delete_room": {
        const target =
          (action.targetName && findRoomByText(next, action.targetName)) ||
          next.rooms[next.rooms.length - 1];
        if (target) {
          next.rooms = next.rooms.filter((r) => r.id !== target.id);
          summaries.push(`✕ Eliminado ${target.name}`);
        }
        break;
      }

      case "set_floor_material": {
        const target = action.targetName ? findRoomByText(next, action.targetName) : undefined;
        next.rooms = next.rooms.map((r) =>
          !target || r.id === target.id ? { ...r, floorMaterial: action.material } : r
        );
        summaries.push(`▦ Piso ${FLOOR_MATERIALS[action.material].label}`);
        break;
      }

      case "set_wall_color": {
        const target = action.targetName ? findRoomByText(next, action.targetName) : undefined;
        next.rooms = next.rooms.map((r) =>
          !target || r.id === target.id ? { ...r, wallColor: action.color } : r
        );
        summaries.push(`🎨 Color de muros actualizado`);
        break;
      }

      case "add_wall": {
        next.walls.push({
          id: makeId("wall"),
          x1: action.x1,
          y1: action.y1,
          x2: action.x2,
          y2: action.y2,
          thickness: action.thickness ?? 0.16,
          height: next.defaultCeilingHeight,
          kind: "interior",
        });
        summaries.push(`+ Muro arquitectónico`);
        break;
      }

      case "add_opening": {
        const target =
          (action.targetRoomName && findRoomByText(next, action.targetRoomName)) ||
          next.rooms[0];
        const count = Math.max(1, Math.min(4, action.count || 1));
        const defaultW =
          action.width ??
          (action.openingType === "window"
            ? 1.4
            : action.openingType === "double_door"
            ? 1.5
            : action.openingType === "sliding_door"
            ? 1.8
            : 0.9);
        for (let i = 0; i < count; i++) {
          const frac = (i + 1) / (count + 1);
          let ox = 2;
          let oy = 0;
          let rot = 0;
          if (target) {
            if (action.side === "north") {
              ox = target.x + target.width * frac;
              oy = target.y;
              rot = 0;
            } else if (action.side === "east") {
              ox = target.x + target.width;
              oy = target.y + target.height * frac;
              rot = 90;
            } else if (action.side === "west") {
              ox = target.x;
              oy = target.y + target.height * frac;
              rot = 90;
            } else {
              ox = target.x + target.width * frac;
              oy = target.y + target.height;
              rot = 0;
            }
          }
          next.openings.push({
            id: makeId("op"),
            type: action.openingType,
            x: Number(ox.toFixed(2)),
            y: Number(oy.toFixed(2)),
            width: Number(defaultW.toFixed(2)),
            rotation: rot,
          });
        }
        summaries.push(`+ ${count} ${action.openingType === "window" ? "ventana(s)" : "puerta(s)"}`);
        break;
      }

      case "add_furniture": {
        const spec = FURNITURE_CATALOG.find((c) => c.kind === action.kind) || FURNITURE_CATALOG[0];
        const target =
          (action.targetRoomName && findRoomByText(next, action.targetRoomName)) ||
          next.rooms[0];
        const cx = target ? target.x + target.width / 2 : 2;
        const cy = target ? target.y + target.height / 2 : 2;
        next.furniture.push({
          id: makeId("furn"),
          kind: spec.kind,
          label: action.label || spec.label,
          x: Number(cx.toFixed(2)),
          y: Number(cy.toFixed(2)),
          width: spec.width,
          depth: spec.depth,
          rotation: 0,
          color: spec.color,
        });
        summaries.push(`+ ${spec.label}`);
        break;
      }

      case "auto_furnish_room": {
        const targets = action.targetRoomName
          ? next.rooms.filter((r) => normalize(r.name).includes(normalize(action.targetRoomName!)))
          : next.rooms;
        for (const room of targets) {
          const items = autoFurnishItems(room);
          next.furniture.push(...items);
        }
        summaries.push(`✦ Mobiliario agregado (${targets.length} espacio/s)`);
        break;
      }

      case "remove_last": {
        if (next.furniture.length > 0) {
          const removed = next.furniture.pop();
          summaries.push(`✕ Quitado ${removed?.label}`);
        } else if (next.openings.length > 0) {
          next.openings.pop();
          summaries.push(`✕ Abertura eliminada`);
        } else if (next.walls.length > 0) {
          next.walls.pop();
          summaries.push(`✕ Muro eliminado`);
        } else if (next.rooms.length > 0) {
          const removed = next.rooms.pop();
          summaries.push(`✕ Eliminado ${removed?.name}`);
        }
        break;
      }

      case "set_unit": {
        next.unit = action.unit;
        summaries.push(`📏 Unidades: ${action.unit.toUpperCase()}`);
        break;
      }

      case "set_visual_style": {
        next.visualStyle = action.visualStyle;
        summaries.push(action.visualStyle === "blueprint" ? "📐 Modo Técnico CAD" : "🎨 Modo Presentación");
        break;
      }

      case "clear_plan": {
        next.rooms = [];
        next.walls = [];
        next.openings = [];
        next.furniture = [];
        next.measurements = [];
        summaries.push("🧹 Plano limpiado");
        break;
      }

      case "load_template": {
        const tpl = PROJECT_TEMPLATES.find((t) => t.id === action.templateId) || PROJECT_TEMPLATES[0];
        next = tpl.create();
        summaries.push(`🏠 Plantilla "${tpl.name}"`);
        break;
      }

      default:
        break;
    }
  }

  return { nextProject: next, summaries };
}
