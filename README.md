# Lector bilingüe · d3magindesign

Landing para cargar un libro en PDF (también `.txt` o `.md`) en inglés u otro idioma, **escucharlo como audiolibro en su idioma original** y ver, en un cuadro de diálogo, **su traducción al castellano con la explicación de cómo se usa el texto y en qué contexto aparece**.

Autor: Mg. Mario Quiroz Martínez · d3magindesign · 2026

## Cómo abrirlo

Sirve la carpeta con un servidor local y abre la dirección en Edge o Chrome:

```powershell
py -3.12 -m http.server 8795 --bind 127.0.0.1 --directory lector-bilingue
```

Luego abre <http://127.0.0.1:8795>. En Claude Code hay una configuración `lector-bilingue` en `.claude/launch.json` con el mismo comando.

Si no tienes un PDF a mano, usa **«Probar con un ejemplo»**. El lector genera un PDF de dominio público (*Alice's Adventures in Wonderland*, 1865, o *Le Tour du monde en quatre-vingts jours*, 1872) con encabezado corrido y números de página, y lo procesa como un libro real.

## Qué hace

| Función | Cómo |
|---|---|
| Extraer el texto del PDF | PDF.js 3.11: reconstruye líneas, títulos y párrafos, une guiones de fin de línea y retira encabezados, pies y números de página repetidos |
| PDF escaneado | OCR con Tesseract.js 5, que se descarga solo si lo pides, en el idioma elegido |
| Audiolibro | Web Speech API: lee oración por oración en la voz del idioma del libro y resalta la palabra que suena. Modos: original, original + castellano, solo castellano |
| Traducción | Google (oraciones alineadas y alternativas), MyMemory (memorias de traductores humanos) o un modelo de IA con tu propia clave |
| Cuadro de diálogo | Pestañas *Traducción*, *Uso y contexto*, *Palabras* y *Glosario*. Se puede arrastrar y minimizar |
| Uso y contexto | Ubicación en el libro, función del párrafo (narración, diálogo, exposición…), registro, conectores, verbos frasales, modismos, falsos amigos, palabras con varios sentidos, nombres recurrentes, hilo con el párrafo anterior y el siguiente, y control de la traducción |
| Palabras clave | Se subrayan hasta 6 por párrafo: verbos frasales, expresiones, falsos amigos, palabras con varios sentidos, arcaísmos y palabras poco frecuentes. La lista más completa es la del inglés; el francés, el italiano y el portugués tienen además expresiones o falsos amigos propios, y en los demás idiomas se marcan las palabras largas y poco repetidas en el libro. En chino, japonés y tailandés no se subrayan, pero cualquier palabra se puede señalar. Punteado para claves y expresiones; ondulado para falsos amigos y palabras con varios sentidos. La pestaña *Palabras* las lista con su pronunciación, su **significado literal** y su **sentido en el pasaje** |
| Cuadro emergente de la palabra | En **cualquier idioma**: al señalar una palabra con el ratón se abre, junto a ella, un cuadro que explica **qué significa en ese pasaje** (con el motivo y un aviso si la traducción automática eligió otro sentido), la oración original y su traducción con la palabra marcada, el **significado literal** y la **pronunciación** (AFI, pronunciación figurada, sílaba fuerte, sonidos difíciles para hispanohablantes) con botones *Escuchar* y *Lento*. Sigue abierto mientras el ratón está encima; con doble clic queda fijo hasta pulsar `Esc` o la ×. *Explicación completa* lo amplía en el cuadro de traducción. En *Ajustes* puede explicarse en el cuadro de traducción o desactivarse |
| Pronunciación | AFI y audio grabado (Free Dictionary API para el inglés; Wiktionary para el francés, alemán, italiano, portugués, neerlandés, catalán, ruso, polaco, turco, sueco, griego, árabe, hebreo, hindi, chino, japonés y coreano), lectura lenta con la voz del sistema, sílabas con la fuerza marcada, una pronunciación figurada con letras del castellano (*considering* → ken·SI·de·ring, *maison* → me·SON, *Träumen* → TROI·men) y cada sonido explicado para hispanohablantes con un ejemplo en ese idioma (la *ʁ* francesa y alemana, las vocales nasales, la *ü*, la *ç* de *ich*…). Hay guía del AFI del inglés, francés, alemán, italiano, portugués, neerlandés y catalán. Si una forma conjugada no tiene transcripción, se usa la de su forma base (*mourut* → *mourir*). En escrituras no latinas se muestra la transliteración (привет → privet). **Según el contexto:** en inglés, las palabras que cambian de pronunciación con su función se leen como pide la oración: *the record* /ˈɹɛkɚd/ RE·kerd frente a *to record* /ɹɪˈkɔɹd/ ri·KORD, *had read* /ɹɛd/, *the use of* /jus/, *close to* /kloʊs/, *a tear* (lágrima) /tɪɹ/, *used to* /just/; el cuadro dice por qué y cómo sería la otra lectura |
| Explicación completa | Desde el cuadro emergente, con «Traducir y explicar» sobre una selección o desde la lista de palabras clave: además de lo anterior, sentidos del diccionario, definiciones y ejemplos, la oración en contexto, memorias de MyMemory, análisis con IA (opcional) y frecuencia en el libro |
| Edición bilingüe | Traducir todo el libro y exportar HTML (intercalado o lado a lado), PDF (intercalado o en dos columnas), Markdown y glosario |

Atajos: `Espacio` reproduce o pausa, `←` `→` cambian de párrafo, `T` abre el cuadro, `E` lee en castellano, `V` cambia la vista, `K` subraya o quita las palabras clave, `?` muestra la ayuda.

## Qué se tomó de los recursos

- **[bilingual_book_maker](https://github.com/Mario55666/bilingual_book_maker)**:
  - **Limpieza:** la eliminación de encabezados y pies repetidos (`pdf_furniture`).
  - **Glosario:** su formato `término → traducción  # nota`, y solo se envían al modelo los términos presentes en el párrafo.
  - **Contexto de sesión:** el resumen que pasa de un párrafo al siguiente (`--use_context session`).
  - **Controles:** el aviso de «eco», cuando la traducción es igual al original.
  - **Salidas:** las ediciones intercalada y lado a lado.
  - **Comando:** la pestaña *Edición bilingüe* genera la orden `make_book.py` equivalente para traducir el libro completo con esa herramienta.
- **Carpeta `Pagina_web`**:
  - **Diseño:** los tokens del sistema d3magindesign (papel cálido, acento terracota, Newsreader, Geist y JetBrains Mono, Phosphor), tomados de `conversor-latex2e.html`.
  - **PDF:** `vendor/jspdf.js`, copiado de `aula-directa-php`.
  - **MyMemory:** la API que ya usa Aula Directa.

## Motores y privacidad

- **Google y MyMemory**:
  - **Sin cuenta:** son gratuitos.
  - **Qué se envía:** el texto del párrafo y nada más.
  - **Límites:** el punto de acceso de Google no es oficial y puede limitar consultas; MyMemory permite unos 5000 caracteres al día.
- **Diccionarios de pronunciación**:
  - **Cuáles:** [Free Dictionary API](https://dictionaryapi.dev/) para el inglés y [Wiktionary](https://en.wiktionary.org/) para todos los idiomas. Ambos sin cuenta; sus datos están bajo CC BY-SA.
  - **Qué se envía:** solo la palabra consultada o señalada, y su forma base (*peeped* → *peep*, *mourut* → *mourir*). Para el sentido en el pasaje, Google recibe la oración de esa palabra con la palabra marcada.
  - **Cómo apagarlo:** desmarca en *Ajustes* «Consultar diccionarios en línea»; las palabras clave y los falsos amigos siguen funcionando con los datos locales.
- **IA (opcional)**:
  - **Proveedores:** Claude (Anthropic), Gemini, cualquier API compatible con OpenAI (OpenRouter, Groq, OmniRoute) u Ollama local.
  - **La clave:** la escribes tú en *Ajustes* y solo viaja al proveedor elegido. Queda en `sessionStorage`, salvo que marques «Recordar».
  - **Qué añade:** un análisis redactado del párrafo y un resumen de sesión.
- **Datos locales**:
  - **Dónde:** el PDF nunca sale del navegador. El progreso, la caché de traducciones y el glosario se guardan en `localStorage` con claves `d3lb:*`.

Traduce solo textos sobre los que tengas derechos o que sean de dominio público.

## Limitaciones conocidas

- **Voces:** dependen del sistema. Si falta la voz del idioma del libro, el lector avisa y lee el libro con la predeterminada. Para las palabras sueltas nunca usa una voz de otro idioma (las voces en castellano deletrean o deforman las palabras extranjeras): se oye el audio grabado del diccionario y, si no lo hay, la pronunciación figurada leída en castellano con la sílaba fuerte acentuada (*considering* → «kensídering»). Las palabras en mayúsculas se leen en minúsculas para que no se deletreen (*CHAPTER*, *CAPÍTULO*); las siglas sin vocales (BBC) se dejan igual. En Windows se añaden en *Configuración › Hora e idioma › Voz*; Microsoft Edge trae voces naturales en línea.
- **Párrafos:** la reconstrucción es heurística. Los PDF con maquetación compleja (tablas, notas al margen, columnas irregulares) pueden partir o unir párrafos de más.
- **Sentido en el pasaje:** sin IA se elige con pistas locales (palabras vecinas, la acepción que usa la traducción de la oración, la traducción de la palabra dentro de su oración, la definición que más comparte con el pasaje). Si el párrafo ya está traducido, manda la acepción que aparece en esa traducción, para que coincida con lo que se lee. Es una ayuda, no un veredicto: el cuadro dice siempre por qué eligió ese sentido.
- **Pronunciación figurada:** es una aproximación con letras del castellano; el audio grabado es la referencia. En francés la fuerza va al final del grupo de palabras; Wiktionary no siempre tiene la transcripción de las formas conjugadas y entonces se muestra la de la forma base, con un aviso.
- **PDF exportado:** usa las fuentes estándar, que solo cubren alfabetos latinos. Para ruso, griego, árabe, chino, etc., exporta el HTML e imprímelo en PDF desde el navegador.

## Archivos

```
lector-bilingue/
├── index.html                 landing, lector, cuadro de diálogo y ajustes
├── css/lector.css             estilos d3magindesign (claro y oscuro, responsivo)
├── js/datos-linguisticos.js   idiomas, voces, conectores, verbos frasales, modismos, falsos amigos y ejemplos
├── js/pronunciacion.js       AFI, sílabas, pronunciación figurada, formas base y diccionarios de pronunciación
├── js/lector.js               lógica: PDF, voz, traducción, palabras clave, explicación y exportación
└── vendor/jspdf.js            jsPDF 2.5.1 (copia de aula-directa-php)
```
