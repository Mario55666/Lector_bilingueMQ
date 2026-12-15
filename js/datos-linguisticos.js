/* Lector bilingüe · d3magindesign
 * Datos lingüísticos para la explicación local (sin IA) del uso y el contexto del texto.
 * Autor: Mg. Mario Quiroz Martínez · 2026
 */
(function () {
  'use strict';

  // code, nombre, voces preferidas (BCP-47), código de Tesseract (OCR)
  const idiomas = [
    { code: 'auto', name: 'Detectar automáticamente', tts: [], ocr: 'eng' },
    { code: 'en', name: 'Inglés', tts: ['en-US', 'en-GB', 'en-AU', 'en-IE'], ocr: 'eng' },
    { code: 'fr', name: 'Francés', tts: ['fr-FR', 'fr-CA', 'fr-BE'], ocr: 'fra' },
    { code: 'de', name: 'Alemán', tts: ['de-DE', 'de-AT', 'de-CH'], ocr: 'deu' },
    { code: 'it', name: 'Italiano', tts: ['it-IT'], ocr: 'ita' },
    { code: 'pt', name: 'Portugués', tts: ['pt-BR', 'pt-PT'], ocr: 'por' },
    { code: 'nl', name: 'Neerlandés', tts: ['nl-NL', 'nl-BE'], ocr: 'nld' },
    { code: 'ca', name: 'Catalán', tts: ['ca-ES'], ocr: 'cat' },
    { code: 'la', name: 'Latín', tts: ['it-IT'], ocr: 'lat' },
    { code: 'ru', name: 'Ruso', tts: ['ru-RU'], ocr: 'rus' },
    { code: 'uk', name: 'Ucraniano', tts: ['uk-UA'], ocr: 'ukr' },
    { code: 'pl', name: 'Polaco', tts: ['pl-PL'], ocr: 'pol' },
    { code: 'el', name: 'Griego', tts: ['el-GR'], ocr: 'ell' },
    { code: 'tr', name: 'Turco', tts: ['tr-TR'], ocr: 'tur' },
    { code: 'sv', name: 'Sueco', tts: ['sv-SE'], ocr: 'swe' },
    { code: 'zh', name: 'Chino', tts: ['zh-CN', 'zh-TW', 'zh-HK'], ocr: 'chi_sim' },
    { code: 'ja', name: 'Japonés', tts: ['ja-JP'], ocr: 'jpn' },
    { code: 'ko', name: 'Coreano', tts: ['ko-KR'], ocr: 'kor' },
    { code: 'ar', name: 'Árabe', tts: ['ar-SA', 'ar-EG'], ocr: 'ara' },
    { code: 'he', name: 'Hebreo', tts: ['he-IL'], ocr: 'heb' },
    { code: 'hi', name: 'Hindi', tts: ['hi-IN'], ocr: 'hin' },
    { code: 'es', name: 'Castellano', tts: ['es-ES', 'es-MX', 'es-US', 'es-419'], ocr: 'spa' }
  ];

  const w = (s) => s.trim().split(/\s+/);

  // Palabras frecuentes: detección de idioma y extracción de palabras clave.
  const stop = {
    en: w(`the of and to a in that is was he for it with as his on be at by i had not are but from or have an they
      which you were her all she there would their we him been has when who will more no if out so said what up its
      about into than them can only other some could time these two may then do first any my now such like our over
      me even most made after also did many before must through back where much your way well down should because each
      just those how too little very make still own see here both being under never same know while last might us old
      off come since go came right used take three it's don't this one again upon nothing nor either`),
    es: w(`de la que el en y a los del se las por un para con no una su al lo como más pero sus le ya o este sí porque
      esta entre cuando muy sin sobre también me hasta hay donde quien desde todo nos durante todos uno les ni contra
      otros ese eso ante ellos e esto mí antes algunos qué unos yo otro otras otra él tanto esa estos mucho quienes nada
      muchos cual poco ella estar estas algunas algo nosotros mi mis tú te ti tu tus ellas era fue había ser es son`),
    fr: w(`de la le et les des en un une du est que il pas pour qui dans ce ne sur se au plus par avec son sa ses mais
      on ou comme nous vous elle ils elles été était avait leur sont fait cette tout aux même aussi bien dont lui sans
      peu ces donc encore alors deux sous très rien qu l d c s n j`),
    de: w(`der die und in den von zu das mit sich des auf für ist im dem nicht ein eine als auch es an werden aus er
      hat dass sie nach wird bei einer um am sind noch wie einem über einen so zum war haben nur oder aber vor zur bis
      mehr durch man sein wurde ich du wir ihr`),
    it: w(`di e il la che in a per un è del non le una si da con i sono al dei alla gli lo più come ma della anche ha
      nel delle questo se suo sua mi ci tra era essere molto quando già perché tutto`),
    pt: w(`de a o que e do da em um para é com não uma os no se na por mais as dos como mas foi ao ele das tem à seu
      sua ou ser quando muito há nos já está eu também só pelo pela até isso ela entre era depois sem mesmo aos ter
      seus quem nas me esse eles estão você`),
    nl: w(`de het een en van in is dat op te zijn met voor niet aan er die maar om ook als dan bij of uit nog wel naar
      kan hij zo door over ze zich tot was heeft wordt hebben`),
    la: w(`et in est non ad cum quod qui quae sed ut si de enim esse sunt etiam per ab ex nec atque autem hoc eius eo
      tamen vel aut nam quam ac`)
  };

  // Conectores y marcadores del discurso: término, equivalente en castellano, función.
  const conectores = {
    en: [
      ['however', 'sin embargo', 'contraste'], ['but', 'pero', 'contraste'], ['yet', 'sin embargo / aun así', 'contraste'],
      ['on the other hand', 'por otro lado', 'contraste'], ['whereas', 'mientras que', 'contraste'],
      ['nevertheless', 'no obstante', 'concesión'], ['nonetheless', 'no obstante', 'concesión'],
      ['although', 'aunque', 'concesión'], ['though', 'aunque', 'concesión'], ['even though', 'aun cuando', 'concesión'],
      ['in spite of', 'a pesar de', 'concesión'], ['despite', 'a pesar de', 'concesión'],
      ['therefore', 'por lo tanto', 'consecuencia'], ['thus', 'así pues', 'consecuencia'], ['hence', 'de ahí que', 'consecuencia'],
      ['consequently', 'en consecuencia', 'consecuencia'], ['as a result', 'como resultado', 'consecuencia'],
      ['because', 'porque', 'causa'], ['since', 'ya que / desde', 'causa o tiempo'], ['for', 'pues (causal, en textos literarios)', 'causa'],
      ['moreover', 'además', 'adición'], ['furthermore', 'además', 'adición'], ['in addition', 'además', 'adición'],
      ['besides', 'además', 'adición'], ['also', 'también', 'adición'],
      ['for example', 'por ejemplo', 'ejemplificación'], ['for instance', 'por ejemplo', 'ejemplificación'],
      ['in other words', 'en otras palabras', 'reformulación'], ['that is', 'es decir', 'reformulación'],
      ['in fact', 'de hecho', 'refuerzo'], ['indeed', 'en efecto', 'refuerzo'], ['of course', 'por supuesto', 'evidencia'],
      ['then', 'entonces / luego', 'secuencia'], ['afterwards', 'después', 'secuencia'], ['meanwhile', 'mientras tanto', 'simultaneidad'],
      ['first', 'primero', 'enumeración'], ['finally', 'finalmente', 'cierre'], ['at last', 'por fin', 'cierre'],
      ['in conclusion', 'en conclusión', 'conclusión'], ['to sum up', 'en resumen', 'conclusión'], ['in short', 'en suma', 'conclusión'],
      ['suddenly', 'de repente', 'giro narrativo'], ['once upon a time', 'había una vez', 'apertura de relato'],
      ['instead', 'en cambio', 'sustitución'], ['otherwise', 'de lo contrario', 'condición'], ['unless', 'a menos que', 'condición'],
      ['similarly', 'del mismo modo', 'comparación'], ['likewise', 'asimismo', 'comparación'],
      ['perhaps', 'quizá', 'duda'], ['so', 'así que / tan', 'consecuencia o intensidad'], ['nor', 'ni', 'negación coordinada'],
      ['when', 'cuando', 'tiempo'], ['while', 'mientras', 'tiempo o contraste'], ['fortunately', 'por suerte', 'valoración']
    ],
    fr: [
      ['cependant', 'sin embargo', 'contraste'], ['pourtant', 'sin embargo', 'contraste'], ['mais', 'pero', 'contraste'],
      ['toutefois', 'no obstante', 'concesión'], ['néanmoins', 'no obstante', 'concesión'], ['bien que', 'aunque', 'concesión'],
      ['donc', 'pues / por lo tanto', 'consecuencia'], ['ainsi', 'así', 'consecuencia'], ['alors', 'entonces', 'secuencia'],
      ['puis', 'luego', 'secuencia'], ['enfin', 'por fin / en fin', 'cierre'], ["d'abord", 'primero', 'enumeración'],
      ['par exemple', 'por ejemplo', 'ejemplificación'], ["c'est-à-dire", 'es decir', 'reformulación'], ['car', 'pues / ya que', 'causa'],
      ['en effet', 'en efecto', 'refuerzo'], ["d'ailleurs", 'por lo demás', 'adición'], ['soudain', 'de repente', 'giro narrativo'],
      ['tout à coup', 'de repente', 'giro narrativo'], ['au contraire', 'al contrario', 'contraste'], ['sinon que', 'salvo que', 'excepción']
    ],
    de: [
      ['aber', 'pero', 'contraste'], ['jedoch', 'sin embargo', 'contraste'], ['trotzdem', 'a pesar de ello', 'concesión'],
      ['deshalb', 'por eso', 'consecuencia'], ['daher', 'por lo tanto', 'consecuencia'], ['also', 'o sea / así que', 'consecuencia'],
      ['dann', 'luego', 'secuencia'], ['schließlich', 'finalmente', 'cierre'], ['zum Beispiel', 'por ejemplo', 'ejemplificación'],
      ['außerdem', 'además', 'adición'], ['plötzlich', 'de repente', 'giro narrativo'], ['nämlich', 'es decir / pues', 'explicación'],
      ['denn', 'pues / porque', 'causa'], ['zuerst', 'primero', 'enumeración']
    ],
    it: [
      ['però', 'pero', 'contraste'], ['tuttavia', 'sin embargo', 'contraste'], ['quindi', 'por lo tanto', 'consecuencia'],
      ['dunque', 'pues', 'consecuencia'], ['allora', 'entonces', 'secuencia'], ['poi', 'luego', 'secuencia'], ['infine', 'por último', 'cierre'],
      ['per esempio', 'por ejemplo', 'ejemplificación'], ['inoltre', 'además', 'adición'], ['invece', 'en cambio', 'contraste'],
      ['improvvisamente', 'de repente', 'giro narrativo'], ['infatti', 'en efecto', 'refuerzo']
    ],
    pt: [
      ['porém', 'sin embargo', 'contraste'], ['contudo', 'no obstante', 'concesión'], ['portanto', 'por lo tanto', 'consecuencia'],
      ['então', 'entonces', 'secuencia'], ['depois', 'después', 'secuencia'], ['finalmente', 'finalmente', 'cierre'],
      ['por exemplo', 'por ejemplo', 'ejemplificación'], ['além disso', 'además', 'adición'], ['de repente', 'de repente', 'giro narrativo'],
      ['aliás', 'por cierto / además', 'adición'], ['entretanto', 'mientras tanto / sin embargo', 'contraste']
    ]
  };

  // Verbos frasales del inglés: formas del verbo, partícula (expresión regular) y sentido.
  const frasales = [
    ['give gives gave given giving', 'up', 'rendirse; dejar de hacer algo'],
    ['look looks looked looking', 'after', 'cuidar de alguien'],
    ['look looks looked looking', 'for', 'buscar'],
    ['look looks looked looking', 'forward to', 'esperar algo con ilusión'],
    ['look looks looked looking', 'about', 'mirar alrededor'],
    ['find finds found finding', 'out', 'averiguar, descubrir'],
    ['turn turns turned turning', 'out', 'resultar (ser)'],
    ['turn turns turned turning', 'down', 'rechazar; bajar el volumen'],
    ['carry carries carried carrying', 'on', 'continuar, seguir adelante'],
    ['carry carries carried carrying', 'out', 'llevar a cabo'],
    ['get gets got gotten getting', 'up', 'levantarse'],
    ['get gets got gotten getting', 'over', 'superar'],
    ['get gets got gotten getting', 'along', 'llevarse bien'],
    ['get gets got gotten getting', 'out', 'salir'],
    ['put puts putting', 'off', 'posponer'],
    ['put puts putting', 'up with', 'soportar, tolerar'],
    ['set sets setting', 'off', 'ponerse en camino; provocar'],
    ['set sets setting', 'up', 'montar, establecer'],
    ['run runs ran running', 'out of', 'quedarse sin algo'],
    ['run runs ran running', 'into', 'encontrarse con alguien por casualidad'],
    ['come comes came coming', 'across', 'toparse con'],
    ['come comes came coming', 'back', 'volver'],
    ['bring brings brought bringing', 'up', 'criar; sacar un tema'],
    ['take takes took taken taking', 'off', 'despegar; quitarse una prenda'],
    ['take takes took taken taking', 'out', 'sacar'],
    ['take takes took taken taking', 'over', 'tomar el control'],
    ['make makes made making', 'up', 'inventar; reconciliarse; componer'],
    ['make makes made making', 'out', 'distinguir, alcanzar a ver'],
    ['break breaks broke broken breaking', 'down', 'averiarse; derrumbarse'],
    ['go goes went gone going', 'on', 'continuar; ocurrir'],
    ['go goes went gone going', 'back', 'volver'],
    ['pick picks picked picking', 'up', 'recoger; aprender sin proponérselo'],
    ['point points pointed pointing', 'out', 'señalar, hacer notar'],
    ['work works worked working', 'out', 'resolver; salir bien; hacer ejercicio'],
    ['figure figures figured figuring', 'out', 'entender, descifrar'],
    ['call calls called calling', 'off', 'cancelar'],
    ['hold holds held holding', 'on', 'esperar; agarrarse'],
    ['keep keeps kept keeping', 'up', 'mantener el ritmo'],
    ['let lets letting', 'down', 'decepcionar'],
    ['show shows showed shown showing', 'up', 'aparecer, presentarse'],
    ['throw throws threw thrown throwing', 'away', 'tirar, desechar'],
    ['wake wakes woke woken waking', 'up', 'despertarse'],
    ['grow grows grew grown growing', 'up', 'crecer, hacerse adulto'],
    ['think thinks thought thinking', 'over', 'pensar detenidamente, reconsiderar'],
    ['hurry hurries hurried hurrying', 'on', 'seguir adelante deprisa'],
    ['fall falls fell fallen falling', 'down', 'caerse'],
    ['sit sits sat sitting', 'down', 'sentarse'],
    ['stand stands stood standing', 'up', 'ponerse de pie'],
    ['pop pops popped popping', 'down', 'meterse de golpe (hacia abajo)'],
    ['start starts started starting', 'to (?:her|his|their|my|your|our) feet', 'ponerse de pie de un salto']
  ];

  // Expresiones idiomáticas: patrón (expresión regular) y sentido.
  const modismos = {
    en: [
      ['out of the way', 'fuera de lo común (o: apartado, que no estorba)'],
      ['once or twice', 'una o dos veces, alguna vez'],
      ['all of a sudden', 'de repente'], ['at last', 'por fin'], ['at once', 'de inmediato; a la vez'],
      ['after all', 'después de todo'], ['in the meantime', 'mientras tanto'], ['by the way', 'por cierto'],
      ['on purpose', 'a propósito, adrede'], ['by heart', 'de memoria'], ['in vain', 'en vano'], ['for good', 'para siempre'],
      ['no wonder', 'no es de extrañar'], ['so to speak', 'por así decirlo'], ['as a matter of fact', 'de hecho'],
      ['time and again', 'una y otra vez'], ['now and then', 'de vez en cuando'], ['once in a while', 'de vez en cuando'],
      ['by chance', 'por casualidad'], ['(?:take|takes|took|taken|taking) (?:it |this |that )?for granted', 'dar por sentado'],
      ['(?:make|makes|made|making) up (?:my|your|his|her|its|our|their) minds?', 'decidirse'],
      ['(?:keep|keeps|kept|keeping) in mind', 'tener en cuenta'], ['(?:make|makes|made|making) sense', 'tener sentido'],
      ['(?:catch|catches|caught|catching) sight of', 'alcanzar a ver'], ['(?:lose|loses|lost|losing) sight of', 'perder de vista'],
      ['(?:take|takes|took|taken|taking) place', 'tener lugar, ocurrir'],
      ['(?:how|what|where|who|why) in the world', '¿cómo / qué… demonios? (refuerza la pregunta)'],
      ['as well as (?:she|he|they|I|we|you) could', 'lo mejor que pudo'],
      ['just in time', 'justo a tiempo'], ['on time', 'puntualmente'], ['out of sight', 'fuera de la vista'],
      ['piece of cake', 'pan comido'], ['break the ice', 'romper el hielo'], ['under the weather', 'indispuesto'],
      ['let alone', 'y mucho menos'], ['by no means', 'de ninguna manera'], ['to say the least', 'por no decir más'],
      ['the other day', 'el otro día'], ['it (?:occurred|occurs) to (?:me|her|him|them|us|you)', 'se le ocurrió (pensar)'],
      ['worth the trouble', 'que merece la pena'], ['close by', 'muy cerca'], ['oh dear', '¡ay, Dios mío! (sorpresa o preocupación)'],
      ['in another moment', 'al instante, un momento después'], ['for some way', 'durante un trecho'],
      ['seemed quite natural', 'le pareció de lo más normal'], ['plenty of time', 'tiempo de sobra'],
      ['here and there', 'aquí y allá'], ['flashed across (?:her|his|my|their) mind', 'se le pasó de pronto por la cabeza']
    ],
    fr: [
      ['tout à coup', 'de repente'], ['en effet', 'en efecto'], ['au fur et à mesure', 'a medida que'], ["avoir l'air", 'parecer'],
      ['il y a', 'hay; hace (tiempo)'], ['tout de suite', 'enseguida'], ['à peine', 'apenas'], ['quant (?:à|aux|au)', 'en cuanto a'],
      ['bien qu', 'aunque (rige subjuntivo)'], ['ne rien', 'no… nada'], ['prendre à tâche', 'empeñarse en'], ['sinon que', 'salvo que'],
      ['à coup sûr', 'sin duda'], ['ne le voyait jamais', 'nunca se le veía']
    ]
  };

  // Falsos amigos: palabra, sentido correcto, sentido engañoso.
  const falsos = {
    en: [
      ['actually', 'en realidad, de hecho', 'actualmente (= currently)'], ['eventually', 'finalmente, con el tiempo', 'eventualmente'],
      ['library', 'biblioteca', 'librería (= bookshop)'], ['sensible', 'sensato', 'sensible (= sensitive)'],
      ['embarrassed', 'avergonzado', 'embarazada (= pregnant)'], ['assist', 'ayudar', 'asistir a (= attend)'],
      ['attend', 'asistir a', 'atender'], ['realize', 'darse cuenta', 'realizar (= carry out)'], ['realise', 'darse cuenta', 'realizar'],
      ['pretend', 'fingir', 'pretender (= intend)'], ['exit', 'salida', 'éxito (= success)'], ['success', 'éxito', 'suceso (= event)'],
      ['carpet', 'alfombra', 'carpeta (= folder)'], ['constipated', 'estreñido', 'constipado (= having a cold)'],
      ['fabric', 'tela', 'fábrica (= factory)'], ['lecture', 'conferencia, clase', 'lectura (= reading)'],
      ['college', 'universidad, facultad', 'colegio (= school)'], ['sympathetic', 'comprensivo', 'simpático (= nice)'],
      ['terrific', 'estupendo', 'terrorífico'], ['large', 'grande', 'largo (= long)'], ['argument', 'discusión', 'argumento (= plot)'],
      ['disgusted', 'asqueado', 'disgustado (= upset)'], ['parents', 'padres', 'parientes (= relatives)'],
      ['relatives', 'parientes', 'relativos'], ['introduce', 'presentar a alguien', 'introducir (= insert)'],
      ['casualty', 'víctima, baja', 'casualidad (= chance)'], ['compromise', 'acuerdo mutuo', 'compromiso (= commitment)'],
      ['deception', 'engaño', 'decepción (= disappointment)'], ['demand', 'exigir', 'demandar (= sue)'],
      ['educated', 'culto, instruido', 'educado (= polite)'], ['excited', 'entusiasmado', 'excitado'],
      ['injury', 'lesión', 'injuria (= insult)'], ['mayor', 'alcalde', 'mayor (= older)'], ['resume', 'reanudar', 'resumir (= summarize)'],
      ['rope', 'cuerda', 'ropa (= clothes)'], ['vicious', 'cruel, feroz', 'vicioso'], ['advertisement', 'anuncio', 'advertencia (= warning)'],
      ['topic', 'tema', 'tópico (= cliché)'], ['contest', 'concurso', 'contestar (= answer)'],
      ['remarkable', 'notable, extraordinario', 'remarcable'], ['conductor', 'director de orquesta; revisor', 'conductor (= driver)'],
      ['stupid', 'aturdido, embotado (en textos del siglo XIX)', 'estúpido como insulto'],
      ['notice', 'aviso; notar', 'noticia (= news)'], ['billion', 'mil millones', 'billón (= trillion)']
    ],
    fr: [
      ['attendre', 'esperar', 'atender'], ['rester', 'quedarse', 'restar'], ['embarrassé', 'incómodo, en apuros', 'embarazada'],
      ['entendre', 'oír', 'entender (= comprendre)'], ['monter', 'subir', 'montar'], ['remarqués', 'notorios, destacados', 'remarcados'],
      ['remarquer', 'notar, fijarse', 'remarcar'], ['large', 'ancho', 'largo'],
      ['comptoirs', 'mostradores; casas de comercio', 'cómputo'], ['galant', 'cortés, caballeroso', 'galán (seductor)'],
      ['fort', 'muy (como adverbio)', 'solo «fuerte»']
    ],
    it: [
      ['burro', 'mantequilla', 'burro (= asino)'], ['salire', 'subir', 'salir (= uscire)'], ['caldo', 'caliente', 'caldo'],
      ['guardare', 'mirar', 'guardar'], ['aceto', 'vinagre', 'aceite (= olio)'], ['subito', 'enseguida', 'súbito']
    ],
    pt: [
      ['esquisito', 'raro, extraño', 'exquisito'], ['polvo', 'pulpo', 'polvo'], ['borracha', 'goma de borrar', 'borracha'],
      ['apelido', 'apodo', 'apellido'], ['oficina', 'taller', 'oficina (= escritório)'], ['propina', 'soborno (en Brasil)', 'propina (= gorjeta)']
    ]
  };

  // Abreviaturas que no cierran oración.
  const abreviaturas = w(`Mr. Mrs. Ms. Dr. St. Mt. vs. e.g. i.e. etc. esq. Esq. Jr. Sr. Prof. Fig. No. Vol. pp. p. cf. Sra. Srta.
    M. Mme. Mlle. Hr. Fr. ca. approx. Co. Inc. Ltd. Gen. Col. Capt. Rev. Hon.`);

  // Textos de ejemplo en dominio público.
  const muestras = {
    en: {
      title: "Alice's Adventures in Wonderland", author: 'Lewis Carroll', year: 1865, lang: 'en',
      header: "ALICE'S ADVENTURES IN WONDERLAND",
      chapter: 'CHAPTER I. Down the Rabbit-Hole',
      paras: [
        'Alice was beginning to get very tired of sitting by her sister on the bank, and of having nothing to do: once or twice she had peeped into the book her sister was reading, but it had no pictures or conversations in it, “and what is the use of a book,” thought Alice “without pictures or conversations?”',
        'So she was considering in her own mind (as well as she could, for the hot day made her feel very sleepy and stupid), whether the pleasure of making a daisy-chain would be worth the trouble of getting up and picking the daisies, when suddenly a White Rabbit with pink eyes ran close by her.',
        'There was nothing so very remarkable in that; nor did Alice think it so very much out of the way to hear the Rabbit say to itself, “Oh dear! Oh dear! I shall be late!” (when she thought it over afterwards, it occurred to her that she ought to have wondered at this, but at the time it all seemed quite natural); but when the Rabbit actually took a watch out of its waistcoat-pocket, and looked at it, and then hurried on, Alice started to her feet, for it flashed across her mind that she had never before seen a rabbit with either a waistcoat-pocket, or a watch to take out of it, and burning with curiosity, she ran across the field after it, and fortunately was just in time to see it pop down a large rabbit-hole under the hedge.',
        'In another moment down went Alice after it, never once considering how in the world she was to get out again.',
        'The rabbit-hole went straight on like a tunnel for some way, and then dipped suddenly down, so suddenly that Alice had not a moment to think about stopping herself before she found herself falling down a very deep well.',
        'Either the well was very deep, or she fell very slowly, for she had plenty of time as she went down to look about her and to wonder what was going to happen next. First, she tried to look down and make out what she was coming to, but it was too dark to see anything; then she looked at the sides of the well, and noticed that they were filled with cupboards and book-shelves; here and there she saw maps and pictures hung upon pegs.'
      ]
    },
    fr: {
      title: 'Le Tour du monde en quatre-vingts jours', author: 'Jules Verne', year: 1872, lang: 'fr',
      header: 'LE TOUR DU MONDE EN QUATRE-VINGTS JOURS',
      chapter: 'CHAPITRE I. Dans lequel Phileas Fogg et Passepartout s’acceptent réciproquement',
      paras: [
        'En l’année 1872, la maison portant le numéro 7 de Saville-row, Burlington Gardens — maison dans laquelle Sheridan mourut en 1814 —, était habitée par Phileas Fogg, esq., l’un des membres les plus singuliers et les plus remarqués du Reform-Club de Londres, bien qu’il semblât prendre à tâche de ne rien faire qui pût attirer l’attention.',
        'À l’un des plus grands orateurs qui honorent l’Angleterre, succédait donc ce Phileas Fogg, personnage énigmatique, dont on ne savait rien, sinon que c’était un fort galant homme et l’un des plus beaux gentlemen de la haute société anglaise.',
        'On disait qu’il ressemblait à Byron — par la tête, car il était irréprochable quant aux pieds —, mais un Byron à moustaches et à favoris, un Byron impassible, qui aurait vécu mille ans sans vieillir.',
        'Anglais, à coup sûr, Phileas Fogg n’était peut-être pas Londonner. On ne le voyait jamais ni à la Bourse, ni à la Banque, ni dans aucun des comptoirs de la Cité.'
      ]
    }
  };

  window.LB_DATOS = { idiomas, stop, conectores, frasales, modismos, falsos, abreviaturas, muestras };
})();
