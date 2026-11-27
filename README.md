# PlanoMágico — Estudio Arquitectónico AI-Native y Voz (CAD + 3D + Fotos)

Alternativa gratuita, moderna y lista para **Vercel** inspirada en **MagicPlan + AutoCAD + Motor 3D de videojuego (Three.js)**, diseñada para trabajar con medidas reales, voz nativa en español, fotografías, dibujos arquitectónicos y recorridos 3D.

- **Liga Pública en Vivo (GitHub Pages):** https://taquion.github.io/plano-magico/
- **Despliegue en 1 Clic en Vercel (con rutas `/api/ai/*`):** https://vercel.com/new/clone?repository-url=https://github.com/taquion/plano-magico

## Capacidades Principales

1. **Plano Arquitectónico CAD 2D Editable y Medible**:
   - Precargado con **Planta Baja (`30.49 m²`)** y plantillas listas para editar o empezar en blanco.
   - Habitaciones, muros, puertas (abatible, doble, corrediza, arco), ventanas, mobiliario a escala y cotas en **metros (`m`)**, **centímetros (`cm`)** o **pies (`ft`)**.
   - Vista **Presentación Color** y **AutoCAD Técnico**, más carga de imágenes/fotos para calcar y **calibrar escala real 1:1**.
2. **Exportación en Formatos Tradicionales CAD y 3D**:
   - **AutoCAD `.dxf`** con capas estándar (`A-MUROS`, `A-PUERTAS`, `A-VENTANAS`, `A-COTAS`, `A-MOBILIARIO`, `A-TEXTOS`).
   - **Plano Vectorial `.svg`**, **Modelo 3D `.obj`**, **Lámina PDF / Impresión**, **`.png`** y respaldo **`.json`**.
3. **Motor 3D de Videojuego en Tiempo Real (Three.js WebGL)**:
   - **Órbita 3D**, **Modo Caminar en Primera Persona (FPS con WASD y controles táctiles en pantalla)** y **Tour Cinematográfico Automático** por cada habitación.
   - Iluminación dinámica (*Mañana*, *Atardecer*, *Noche con lámparas interiores*).
4. **Cámara, Fotografías y Estudio Visual (Foto ↔ Dibujo ↔ Render)**:
   - Captura en vivo o galería, anotación de medidas reales sobre fotografías, conversión **Fotografía → Dibujo CAD/Blueprint/Tinta** con extracción de muros editables, y **Dibujo / 3D → Render** con comparador Antes/Después.
5. **IA Nativa y Control por Voz en Español (`es-MX`)**:
   - Funciona **100% gratis sin API keys**; opcionalmente soporta `GEMINI_API_KEY` u `OPENAI_API_KEY` en Vercel.
