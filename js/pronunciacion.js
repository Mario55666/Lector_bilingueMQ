/* Lector bilingüe · Pronunciación (inglés y otros idiomas)
 * Autor: Mg. Mario Quiroz Martínez · 2026
 *
 * Lee una transcripción en el AFI (alfabeto fonético internacional), la separa en sílabas,
 * marca el acento, la escribe como «pronunciación figurada» para hispanohablantes y explica
 * cada sonido. Tiene una tabla de sonidos para el inglés y otra para los demás idiomas
 * (francés, alemán, italiano, portugués, neerlandés, catalán, ruso…). Las transcripciones y
 * los audios vienen de Free Dictionary API (dictionaryapi.dev, solo inglés, con datos de
 * Wiktionary) y de Wiktionary para todos los idiomas.
 * También trae las listas que usa el lector para elegir las palabras clave del inglés.
 */
(function () {
  'use strict';

  // Sonidos: símbolo AFI, tipo (v vocal, d diptongo, c consonante), explicación breve (c),
  // explicación completa (es), ejemplo y letras de la pronunciación figurada (f).
  const SONIDOS = [
    { s: 'iː', t: 'v', c: 'i larga', es: 'i larga y tensa, con los labios estirados.', ej: 'see /siː/', f: 'i' },
    { s: 'i', t: 'v', c: 'i', es: 'i breve y tensa; aparece al final de palabra o ante otra vocal.', ej: 'happy /ˈhæpi/', f: 'i' },
    { s: 'ɪ', t: 'v', c: 'i breve y relajada', es: 'i breve y relajada, a medio camino entre la i y la e.', ej: 'sit /sɪt/', f: 'i' },
    { s: 'e', t: 'v', c: 'e', es: 'e parecida a la castellana.', ej: 'bed /bed/', f: 'e' },
    { s: 'ɛː', t: 'v', c: 'e larga y abierta', es: 'e larga y abierta (notación británica reciente de /eə/).', ej: 'hair /hɛː/', f: 'e' },
    { s: 'eː', t: 'v', c: 'e larga', es: 'e larga (notación británica reciente de /eə/).', ej: 'hair /heː/', f: 'e' },
    { s: 'ɛ', t: 'v', c: 'e abierta', es: 'e algo más abierta que la castellana (otra forma de escribir /e/).', ej: 'bed /bɛd/', f: 'e' },
    { s: 'æ', t: 'v', c: 'a muy abierta, casi e', es: 'a muy abierta, entre la a y la e: abre la boca como para decir «a» y pronuncia «e».', ej: 'cat /kæt/', f: 'a' },
    { s: 'a', t: 'v', c: 'a', es: 'a abierta; en inglés aparece sobre todo en los diptongos /aɪ/ y /aʊ/.', ej: 'my /maɪ/', f: 'a' },
    { s: 'ʌ', t: 'v', c: 'a breve y relajada', es: 'a breve y relajada, dicha sin esfuerzo y con la boca poco abierta.', ej: 'cup /kʌp/', f: 'a' },
    { s: 'ɑː', t: 'v', c: 'a larga, del fondo', es: 'a larga y abierta, que se forma al fondo de la boca.', ej: 'car /kɑː/', f: 'a' },
    { s: 'ɑ', t: 'v', c: 'a abierta, del fondo', es: 'a abierta que se forma al fondo de la boca (inglés de EE. UU.).', ej: 'hot /hɑt/', f: 'a' },
    { s: 'ɒ', t: 'v', c: 'o breve y abierta', es: 'o breve y abierta, con los labios algo redondeados (inglés británico).', ej: 'hot /hɒt/', f: 'o' },
    { s: 'ɔː', t: 'v', c: 'o larga', es: 'o larga, con los labios redondeados.', ej: 'saw /sɔː/', f: 'o' },
    { s: 'ɔ', t: 'v', c: 'o abierta', es: 'o abierta, con los labios redondeados.', ej: 'thought /θɔt/', f: 'o' },
    { s: 'o', t: 'v', c: 'o cerrada', es: 'o cerrada; aparece sobre todo en el diptongo /oʊ/.', ej: 'go /ɡoʊ/', f: 'o' },
    { s: 'ʊ', t: 'v', c: 'u breve y relajada', es: 'u breve y relajada, con los labios poco redondeados.', ej: 'book /bʊk/', f: 'u' },
    { s: 'uː', t: 'v', c: 'u larga', es: 'u larga, con los labios redondeados.', ej: 'food /fuːd/', f: 'u' },
    { s: 'u', t: 'v', c: 'u', es: 'u breve y tensa.', ej: 'influence /ˈɪnfluəns/', f: 'u' },
    { s: 'ə', t: 'v', c: 'schwa: vocal neutra y débil', es: 'schwa, la vocal más frecuente del inglés: neutra y débil, como una e o una a apagadas. Solo aparece en sílabas sin acento.', ej: 'about /əˈbaʊt/', f: 'e' },
    { s: 'ɜː', t: 'v', c: 'vocal larga entre e y o', es: 'vocal larga a medio camino entre la e y la o, sin redondear los labios (inglés británico, sin r).', ej: 'bird /bɜːd/', f: 'er' },
    { s: 'ɜ', t: 'v', c: 'vocal entre e y o', es: 'vocal a medio camino entre la e y la o, sin redondear los labios.', ej: 'bird /bɜd/', f: 'er' },
    { s: 'ɝ', t: 'v', c: '«er» acentuada', es: 'vocal con r acentuada (EE. UU.): di «er» curvando la punta de la lengua hacia atrás, sin que toque el paladar.', ej: 'bird /bɝd/', f: 'er' },
    { s: 'ɚ', t: 'v', c: '«er» débil', es: 'schwa con r, sin acento (EE. UU.): una «er» breve y débil.', ej: 'butter /ˈbʌɾɚ/', f: 'er' },
    { s: 'ɐ', t: 'v', c: 'a breve y central', es: 'a breve y central (habla rápida o inglés de Australia).', ej: 'cup /kɐp/', f: 'a' },
    { s: 'ɨ', t: 'v', c: 'i central', es: 'i relajada y central, variante de /ɪ/ o de /ə/.', ej: 'roses /ˈɹoʊzɨz/', f: 'i' },
    { s: 'ʉ', t: 'v', c: 'u adelantada', es: 'u adelantada, sin redondear mucho los labios.', ej: 'goose /ɡʉːs/', f: 'u' },
    { s: 'ɵ', t: 'v', c: 'o central', es: 'o central y relajada.', ej: 'go /ɡɵʉ/', f: 'o' },
    { s: 'eɪ', t: 'd', c: '«ei»', es: 'diptongo: empieza en e y se desliza hacia i, como en «rey».', ej: 'day /deɪ/', f: 'ei' },
    { s: 'aɪ', t: 'd', c: '«ai»', es: 'diptongo «ai», como en «hay».', ej: 'my /maɪ/', f: 'ai' },
    { s: 'ɔɪ', t: 'd', c: '«oi»', es: 'diptongo «oi», como en «hoy».', ej: 'boy /bɔɪ/', f: 'oi' },
    { s: 'aʊ', t: 'd', c: '«au»', es: 'diptongo «au», como en «causa».', ej: 'now /naʊ/', f: 'au' },
    { s: 'əʊ', t: 'd', c: '«ou» británica', es: 'diptongo británico: empieza en una vocal neutra y termina en u.', ej: 'go /ɡəʊ/', f: 'ou' },
    { s: 'oʊ', t: 'd', c: '«ou» estadounidense', es: 'diptongo de EE. UU.: una o que se cierra hacia u.', ej: 'go /ɡoʊ/', f: 'ou' },
    { s: 'ɪə', t: 'd', c: '«ia» británica', es: 'diptongo británico: i que termina en una vocal neutra.', ej: 'near /nɪə/', f: 'ia' },
    { s: 'eə', t: 'd', c: '«ea» británica', es: 'diptongo británico: e que termina en una vocal neutra.', ej: 'hair /heə/', f: 'ea' },
    { s: 'ɛə', t: 'd', c: '«ea» británica', es: 'diptongo británico: e abierta que termina en una vocal neutra.', ej: 'hair /hɛə/', f: 'ea' },
    { s: 'ʊə', t: 'd', c: '«ua» británica', es: 'diptongo británico: u que termina en una vocal neutra.', ej: 'tour /tʊə/', f: 'ua' },
    { s: 'tʃ', t: 'c', c: 'ch', es: 'ch, como en «chico».', ej: 'chair /tʃeə/', f: 'ch' },
    { s: 'dʒ', t: 'c', c: 'y fuerte («¡yo!»)', es: 'como una y fuerte al empezar a hablar («¡yo!»); suena como la j de «John».', ej: 'job /dʒɒb/', f: 'y' },
    { s: 'p', t: 'c', c: 'p con soplo', es: 'p; al empezar una sílaba acentuada sale con un soplo de aire.', ej: 'pen /pen/', f: 'p' },
    { s: 'b', t: 'c', c: 'b fuerte', es: 'b con los labios bien cerrados, también entre vocales (más fuerte que la b de «haba»).', ej: 'big /bɪɡ/', f: 'b' },
    { s: 't', t: 'c', c: 't con soplo', es: 't con la punta de la lengua en las encías, detrás de los dientes de arriba, y un soplo de aire.', ej: 'ten /ten/', f: 't' },
    { s: 'd', t: 'c', c: 'd fuerte', es: 'd con la punta de la lengua en las encías; no se suaviza entre vocales.', ej: 'day /deɪ/', f: 'd' },
    { s: 'k', t: 'c', c: 'k con soplo', es: 'k (la c de «casa»), con un soplo de aire al empezar una sílaba acentuada.', ej: 'key /kiː/', f: 'k' },
    { s: 'ɡ', t: 'c', c: 'g de «gato»', es: 'g siempre fuerte, como en «gato», también ante e o i.', ej: 'go /ɡəʊ/', f: 'g' },
    { s: 'g', t: 'c', c: 'g de «gato»', es: 'g siempre fuerte, como en «gato», también ante e o i.', ej: 'go /ɡəʊ/', f: 'g' },
    { s: 'f', t: 'c', c: 'f', es: 'f, como la castellana.', ej: 'fish /fɪʃ/', f: 'f' },
    { s: 'v', t: 'c', c: 'v (una f con voz)', es: 'v: los dientes de arriba tocan el labio inferior y la garganta vibra. No es la b castellana.', ej: 'very /ˈveɹi/', f: 'v' },
    { s: 'θ', t: 'c', c: 'z de España', es: 'la punta de la lengua entre los dientes y sin voz, como la z de España en «zapato».', ej: 'think /θɪŋk/', f: 'z' },
    { s: 'ð', t: 'c', c: 'd suave, lengua entre dientes', es: 'la lengua entre los dientes y con voz, como la d suave de «nada».', ej: 'this /ðɪs/', f: 'd' },
    { s: 's', t: 'c', c: 's', es: 's, como la castellana.', ej: 'see /siː/', f: 's' },
    { s: 'z', t: 'c', c: 's sonora (zumba)', es: 's sonora: una s que zumba porque la garganta vibra.', ej: 'zoo /zuː/, is /ɪz/', f: 's' },
    { s: 'ʃ', t: 'c', c: 'sh', es: 'sh, como cuando pides silencio («¡shh!»).', ej: 'she /ʃiː/', f: 'sh' },
    { s: 'ʒ', t: 'c', c: 'y rioplatense', es: 'como la ll o la y del Río de la Plata en «calle» o «yo».', ej: 'vision /ˈvɪʒən/', f: 'y' },
    { s: 'h', t: 'c', c: 'j muy suave', es: 'una j muy suave: solo aire, sin raspar la garganta.', ej: 'house /haʊs/', f: 'j' },
    { s: 'm', t: 'c', c: 'm', es: 'm.', ej: 'man /mæn/', f: 'm' },
    { s: 'n', t: 'c', c: 'n', es: 'n.', ej: 'no /nəʊ/', f: 'n' },
    { s: 'ŋ', t: 'c', c: 'n de «tengo», sin g', es: 'n nasal que se forma al fondo de la boca, como la n de «tengo»; la g no se pronuncia.', ej: 'sing /sɪŋ/', f: 'ng' },
    { s: 'l', t: 'c', c: 'l', es: 'l; al final de sílaba es más oscura, con la lengua retraída.', ej: 'leg /leɡ/, feel /fiːl/', f: 'l' },
    { s: 'ɫ', t: 'c', c: 'l oscura', es: 'l oscura, con la parte de atrás de la lengua levantada (final de sílaba).', ej: 'feel /fiːɫ/', f: 'l' },
    { s: 'ɹ', t: 'c', c: 'r suave, sin vibrar', es: 'r inglesa: la lengua se curva hacia atrás sin tocar el paladar y no vibra.', ej: 'red /ɹed/', f: 'r' },
    { s: 'r', t: 'c', c: 'r suave, sin vibrar', es: 'r inglesa: la lengua se curva hacia atrás sin tocar el paladar y no vibra.', ej: 'red /red/', f: 'r' },
    { s: 'ɾ', t: 'c', c: 'r simple', es: 'r simple, como en «pero»: en EE. UU., la t o la d entre vocales suenan así.', ej: 'water /ˈwɔɾɚ/', f: 'r' },
    { s: 'j', t: 'c', c: 'y', es: 'y suave, como en «ya» o «hielo».', ej: 'yes /jes/', f: 'y' },
    { s: 'w', t: 'c', c: 'u breve («hue»)', es: 'u breve que se une a la vocal siguiente, como en «huevo».', ej: 'we /wiː/', f: 'u' },
    { s: 'ʍ', t: 'c', c: '«ju» sin voz', es: 'w sin voz: pronunciación antigua o escocesa de «wh».', ej: 'which /ʍɪtʃ/', f: 'ju' },
    { s: 'x', t: 'c', c: 'j castellana', es: 'j castellana; aparece en préstamos y en el inglés de Escocia.', ej: 'loch /lɒx/', f: 'j' },
    { s: 'ʔ', t: 'c', c: 'corte de aire', es: 'golpe de glotis: un corte breve del aire en lugar de la t.', ej: 'button /ˈbʌʔn̩/', f: '' }
  ];
  const SIGNOS = [
    { s: 'ˈ', t: 'm', c: 'acento principal', es: 'acento principal: la sílaba que sigue se pronuncia más fuerte, más larga y más aguda.' },
    { s: 'ˌ', t: 'm', c: 'acento secundario', es: 'acento secundario: la sílaba que sigue tiene algo de fuerza, pero menos que la principal.' },
    { s: 'ː', t: 'm', c: 'vocal larga', es: 'la vocal anterior se alarga.' },
    { s: '.', t: 'm', c: 'límite de sílaba', es: 'separa las sílabas.' },
    { s: '◌̩', t: 'm', c: 'consonante silábica', es: 'la l, la n o la m forman sílaba ellas solas, sin vocal.', ej: 'button /ˈbʌtn̩/' },
    { s: '( )', t: 'm', c: 'sonido optativo', es: 'sonido que unos hablantes pronuncian y otros no.' },
    { s: '/ /', t: 'm', c: 'transcripción', es: 'entre barras van los sonidos que distinguen palabras (transcripción fonémica).' }
  ];
  // Sonidos de los demás idiomas (francés, alemán, italiano, portugués, neerlandés, catalán, ruso…):
  // explicación para hispanohablantes y un ejemplo por idioma, que se escucha con la voz de ese idioma.
  const GEN = [
    { s: 'i', t: 'v', c: 'i', es: 'i como la castellana, tensa.', ej: { fr: 'lit /li/', de: 'Liebe /ˈliːbə/', it: 'vino /ˈvi.no/', pt: 'vida /ˈvi.dɐ/', nl: 'niet /nit/', ca: 'fil /fil/' }, f: 'i' },
    { s: 'y', t: 'v', c: 'ü: una i con labios de u', es: 'di «i» con los labios redondeados como para silbar: es la u francesa o la ü alemana.', ej: { fr: 'lune /lyn/', de: 'über /ˈyːbɐ/', nl: 'nu /ny/' }, f: 'ü' },
    { s: 'ɨ', t: 'v', c: 'i central', es: 'i hacia el centro de la boca, sin redondear los labios (la e débil del portugués de Portugal, la ы rusa).', ej: { pt: 'pedir /pɨˈdiɾ/', ru: 'сын /sɨn/' }, f: 'i' },
    { s: 'ʉ', t: 'v', c: 'u adelantada', es: 'u pronunciada hacia delante, casi ü.', f: 'ü' },
    { s: 'ɯ', t: 'v', c: 'u sin redondear', es: 'u con los labios estirados, sin redondearlos (turco, japonés).', ej: { tr: 'kız /kɯz/' }, f: 'u' },
    { s: 'u', t: 'v', c: 'u', es: 'u como la castellana, con los labios redondeados.', ej: { fr: 'tout /tu/', de: 'gut /ɡuːt/', it: 'luna /ˈlu.na/', pt: 'tu /tu/', nl: 'goed /ɣut/' }, f: 'u' },
    { s: 'ɪ', t: 'v', c: 'i breve y abierta', es: 'i breve y relajada, casi una e.', ej: { de: 'mit /mɪt/', nl: 'dit /dɪt/' }, f: 'i' },
    { s: 'ʏ', t: 'v', c: 'ü breve y abierta', es: 'ü breve y relajada: una i dicha con los labios redondeados, sin tensión.', ej: { de: 'Glück /ɡlʏk/', nl: 'put /pʏt/' }, f: 'ü' },
    { s: 'ʊ', t: 'v', c: 'u breve y abierta', es: 'u breve y relajada, con los labios poco redondeados.', ej: { de: 'Mutter /ˈmʊtɐ/' }, f: 'u' },
    { s: 'e', t: 'v', c: 'e cerrada', es: 'e cerrada, con la boca poco abierta (más cerrada que la castellana).', ej: { fr: 'été /e.te/', de: 'See /zeː/', it: 'sera /ˈse.ra/', pt: 'medo /ˈme.du/' }, f: 'e' },
    { s: 'ø', t: 'v', c: 'ö: una e con labios de o', es: 'di «e» con los labios redondeados como para «o»: la eu francesa o la ö alemana.', ej: { fr: 'peu /pø/', de: 'schön /ʃøːn/', nl: 'neus /nøs/' }, f: 'ö' },
    { s: 'ɘ', t: 'v', c: 'e central', es: 'e neutra, hacia el centro de la boca.', f: 'e' },
    { s: 'ɵ', t: 'v', c: 'ö central', es: 'o central, con los labios poco redondeados.', f: 'ö' },
    { s: 'ɤ', t: 'v', c: 'o sin redondear', es: 'o con los labios estirados, sin redondearlos.', f: 'o' },
    { s: 'o', t: 'v', c: 'o cerrada', es: 'o cerrada, con los labios bien redondeados.', ej: { fr: 'beau /bo/', de: 'Sohn /zoːn/', it: 'sole /ˈso.le/', pt: 'avô /ɐˈvo/' }, f: 'o' },
    { s: 'ə', t: 'v', c: 'vocal neutra', es: 'vocal neutra y débil, como una e apagada.', ej: { fr: 'le /lə/', de: 'bitte /ˈbɪtə/', nl: 'de /də/', ca: 'casa /ˈka.zə/' }, f: 'e' },
    { s: 'ɛ', t: 'v', c: 'e abierta', es: 'e abierta, con la boca más abierta que en la e castellana.', ej: { fr: 'père /pɛʁ/', de: 'Bett /bɛt/', it: 'bene /ˈbɛ.ne/', pt: 'pé /pɛ/', ca: 'cel /sɛl/' }, f: 'e' },
    { s: 'œ', t: 'v', c: 'ö abierta', es: 'e abierta dicha con los labios redondeados (la eu de «peur»).', ej: { fr: 'peur /pœʁ/', de: 'können /ˈkœnən/' }, f: 'ö' },
    { s: 'ɜ', t: 'v', c: 'vocal entre e y o', es: 'vocal a medio camino entre la e y la o, sin redondear los labios.', f: 'e' },
    { s: 'ʌ', t: 'v', c: 'a breve y relajada', es: 'a breve, dicha con poco esfuerzo.', f: 'a' },
    { s: 'ɔ', t: 'v', c: 'o abierta', es: 'o abierta, con la boca más abierta que en la o castellana.', ej: { fr: 'porte /pɔʁt/', de: 'Sonne /ˈzɔnə/', it: 'notte /ˈnɔt.te/', pt: 'avó /ɐˈvɔ/' }, f: 'o' },
    { s: 'æ', t: 'v', c: 'a muy abierta, casi e', es: 'a muy abierta, entre la a y la e.', f: 'a' },
    { s: 'ɐ', t: 'v', c: 'a cerrada y breve', es: 'a cerrada y breve, entre la a y la e (portugués; la «-er» final del alemán).', ej: { pt: 'casa /ˈka.zɐ/', de: 'Vater /ˈfaːtɐ/' }, f: 'a' },
    { s: 'a', t: 'v', c: 'a', es: 'a como la castellana.', ej: { fr: 'patte /pat/', de: 'Mann /man/', it: 'casa /ˈka.sa/', pt: 'pá /pa/' }, f: 'a' },
    { s: 'ɑ', t: 'v', c: 'a del fondo', es: 'a abierta que se forma al fondo de la boca.', ej: { fr: 'pâte /pɑt/', nl: 'wat /ʋɑt/' }, f: 'a' },
    { s: 'ɒ', t: 'v', c: 'o abierta', es: 'o muy abierta, con los labios algo redondeados.', f: 'o' },
    { s: 'ɑ̃', t: 'v', c: 'a nasal', es: 'a nasal: el aire sale también por la nariz y la n no se pronuncia.', ej: { fr: 'enfant /ɑ̃.fɑ̃/' }, f: 'an' },
    { s: 'ɔ̃', t: 'v', c: 'o nasal', es: 'o nasal: el aire sale también por la nariz y la n no se pronuncia.', ej: { fr: 'bon /bɔ̃/' }, f: 'on' },
    { s: 'ɛ̃', t: 'v', c: 'e nasal', es: 'e abierta nasal: el aire sale también por la nariz y la n no se pronuncia.', ej: { fr: 'vin /vɛ̃/' }, f: 'en' },
    { s: 'œ̃', t: 'v', c: 'ö nasal', es: 'ö abierta nasal (hoy casi siempre se dice como /ɛ̃/).', ej: { fr: 'brun /bʁœ̃/' }, f: 'en' },
    { s: 'ɐ̃', t: 'v', c: 'a nasal', es: 'a cerrada nasal: el aire sale también por la nariz.', ej: { pt: 'lã /ˈlɐ̃/' }, f: 'an' },
    { s: 'ã', t: 'v', c: 'a nasal', es: 'a nasal: el aire sale también por la nariz.', ej: { pt: 'lã /ˈlɐ̃/' }, f: 'an' },
    { s: 'ẽ', t: 'v', c: 'e nasal', es: 'e nasal: el aire sale también por la nariz y la n apenas suena.', ej: { pt: 'tempo /ˈtẽ.pu/' }, f: 'en' },
    { s: 'ĩ', t: 'v', c: 'i nasal', es: 'i nasal: el aire sale también por la nariz.', ej: { pt: 'fim /ˈfĩ/' }, f: 'in' },
    { s: 'õ', t: 'v', c: 'o nasal', es: 'o nasal: el aire sale también por la nariz.', ej: { pt: 'som /ˈsõ/' }, f: 'on' },
    { s: 'ũ', t: 'v', c: 'u nasal', es: 'u nasal: el aire sale también por la nariz.', ej: { pt: 'um /ˈũ/' }, f: 'un' },
    { s: 'aɪ', t: 'd', c: '«ai»', es: 'diptongo «ai», como en «hay».', ej: { de: 'mein /maɪn/' }, f: 'ai' },
    { s: 'aʊ', t: 'd', c: '«au»', es: 'diptongo «au», como en «causa».', ej: { de: 'Haus /haʊs/' }, f: 'au' },
    { s: 'ɔʏ', t: 'd', c: '«oi»', es: 'diptongo «oi», como en «hoy», con la i algo redondeada.', ej: { de: 'Leute /ˈlɔʏtə/' }, f: 'oi' },
    { s: 'ɔɪ', t: 'd', c: '«oi»', es: 'diptongo «oi», como en «hoy».', f: 'oi' },
    { s: 'ɛi', t: 'd', c: '«ei» abierta', es: 'diptongo: e abierta que se desliza hacia i.', ej: { nl: 'tijd /tɛit/' }, f: 'ei' },
    { s: 'œy', t: 'd', c: '«öü»', es: 'diptongo: ö abierta que se desliza hacia ü.', ej: { nl: 'huis /ɦœys/' }, f: 'öi' },
    { s: 'p', t: 'c', c: 'p', es: 'p como la castellana (en alemán y en neerlandés, a veces con un leve soplo).', ej: { fr: 'pain /pɛ̃/', it: 'pane /ˈpa.ne/' }, f: 'p' },
    { s: 'b', t: 'c', c: 'b fuerte', es: 'b con los labios bien cerrados, también entre vocales (más fuerte que la b de «haba»).', ej: { fr: 'bon /bɔ̃/' }, f: 'b' },
    { s: 't', t: 'c', c: 't', es: 't como la castellana.', ej: { fr: 'tout /tu/', it: 'tutto /ˈtut.to/' }, f: 't' },
    { s: 'd', t: 'c', c: 'd fuerte', es: 'd fuerte, que no se suaviza entre vocales.', ej: { fr: 'dans /dɑ̃/' }, f: 'd' },
    { s: 'k', t: 'c', c: 'k', es: 'k, la c de «casa».', ej: { fr: 'car /kaʁ/', it: 'casa /ˈka.sa/' }, f: 'k' },
    { s: 'ɡ', t: 'c', c: 'g de «gato»', es: 'g siempre fuerte, como en «gato», también ante e o i.', ej: { fr: 'gare /ɡaʁ/', de: 'gut /ɡuːt/' }, f: 'g' },
    { s: 'g', t: 'c', c: 'g de «gato»', es: 'g siempre fuerte, como en «gato», también ante e o i.', ej: { fr: 'gare /ɡaʁ/' }, f: 'g' },
    { s: 'f', t: 'c', c: 'f', es: 'f como la castellana.', ej: { fr: 'feu /fø/' }, f: 'f' },
    { s: 'v', t: 'c', c: 'v (una f con voz)', es: 'v: los dientes de arriba tocan el labio inferior y la garganta vibra; no es la b castellana.', ej: { fr: 'vin /vɛ̃/', de: 'Wasser /ˈvasɐ/', it: 'vino /ˈvi.no/', pt: 'vinho /ˈvi.ɲu/' }, f: 'v' },
    { s: 'ʋ', t: 'c', c: 'v suave', es: 'v suave, casi una u: los dientes apenas rozan el labio.', ej: { nl: 'wat /ʋɑt/' }, f: 'v' },
    { s: 'θ', t: 'c', c: 'z de España', es: 'la punta de la lengua entre los dientes y sin voz, como la z de España.', f: 'z' },
    { s: 'ð', t: 'c', c: 'd suave', es: 'la lengua entre los dientes y con voz, como la d suave de «nada».', f: 'd' },
    { s: 's', t: 'c', c: 's', es: 's como la castellana.', ej: { fr: 'sel /sɛl/' }, f: 's' },
    { s: 'z', t: 'c', c: 's sonora (zumba)', es: 's sonora: una s que zumba porque la garganta vibra.', ej: { fr: 'rose /ʁoz/', de: 'Sonne /ˈzɔnə/', it: 'rosa /ˈrɔ.za/', pt: 'casa /ˈka.zɐ/' }, f: 's' },
    { s: 'ʃ', t: 'c', c: 'sh', es: 'sh, como cuando pides silencio («¡shh!»).', ej: { fr: 'chat /ʃa/', de: 'Schule /ˈʃuːlə/', it: 'scena /ˈʃɛ.na/', pt: 'chave /ˈʃa.vɨ/' }, f: 'sh' },
    { s: 'ʒ', t: 'c', c: 'y rioplatense', es: 'como la y o la ll del Río de la Plata en «yo» o «calle».', ej: { fr: 'je /ʒə/', pt: 'janela /ʒɐˈnɛ.lɐ/' }, f: 'y' },
    { s: 'ɕ', t: 'c', c: 'sh suave', es: 'sh suave, con la lengua contra el paladar.', f: 'sh' },
    { s: 'ʑ', t: 'c', c: 'y suave', es: 'y sonora y suave, con la lengua contra el paladar.', f: 'y' },
    { s: 'ʂ', t: 'c', c: 'sh retrofleja', es: 'sh con la punta de la lengua curvada hacia atrás.', f: 'sh' },
    { s: 'ʐ', t: 'c', c: 'y retrofleja', es: 'y sonora con la punta de la lengua curvada hacia atrás.', f: 'y' },
    { s: 'ç', t: 'c', c: 'j muy suave, de «hi»', es: 'j muy suave formada contra el paladar: el sonido de susurrar «hi».', ej: { de: 'ich /ɪç/' }, f: 'j' },
    { s: 'x', t: 'c', c: 'j castellana', es: 'j castellana.', ej: { de: 'Bach /bax/', ru: 'хорошо /xərɐˈʂo/' }, f: 'j' },
    { s: 'χ', t: 'c', c: 'j raspada', es: 'j muy raspada, al fondo de la garganta.', ej: { nl: 'acht /ɑχt/' }, f: 'j' },
    { s: 'ɣ', t: 'c', c: 'g suave', es: 'g suave, como en «lago».', ej: { nl: 'goed /ɣut/' }, f: 'g' },
    { s: 'β', t: 'c', c: 'b suave', es: 'b suave, como en «haba».', f: 'b' },
    { s: 'h', t: 'c', c: 'j muy suave', es: 'aspiración suave: solo aire, sin raspar la garganta.', ej: { de: 'Haus /haʊs/' }, f: 'j' },
    { s: 'ɦ', t: 'c', c: 'j suave y sonora', es: 'aspiración suave con voz.', ej: { nl: 'huis /ɦœys/' }, f: 'j' },
    { s: 'ʁ', t: 'c', c: 'r de garganta', es: 'r que se forma en la garganta con la parte de atrás de la lengua: parecida a una j suave y sonora (r francesa y alemana).', ej: { fr: 'rue /ʁy/', de: 'rot /ʁoːt/', pt: 'rato /ˈʁa.tu/' }, f: 'r' },
    { s: 'ʀ', t: 'c', c: 'r de garganta vibrante', es: 'r que vibra en la garganta, con la campanilla.', f: 'r' },
    { s: 'r', t: 'c', c: 'r de «perro»', es: 'r vibrante múltiple, como en «perro».', ej: { it: 'terra /ˈtɛr.ra/', ru: 'рука /rʊˈka/' }, f: 'r' },
    { s: 'ɾ', t: 'c', c: 'r de «pero»', es: 'r simple, como en «pero».', ej: { pt: 'caro /ˈka.ɾu/', ca: 'cara /ˈka.ɾə/' }, f: 'r' },
    { s: 'ɹ', t: 'c', c: 'r suave, sin vibrar', es: 'r suave: la lengua se acerca al paladar sin tocarlo y no vibra.', f: 'r' },
    { s: 'l', t: 'c', c: 'l', es: 'l como la castellana.', ej: { fr: 'lit /li/' }, f: 'l' },
    { s: 'ɫ', t: 'c', c: 'l oscura', es: 'l oscura, con la parte de atrás de la lengua levantada.', ej: { pt: 'mal /ˈmaɫ/', ca: 'cel /ˈsɛɫ/' }, f: 'l' },
    { s: 'ʎ', t: 'c', c: 'll tradicional', es: 'll en un solo sonido, como la de quienes la distinguen de la y («calle»).', ej: { it: 'figlio /ˈfiʎ.ʎo/', pt: 'filho /ˈfi.ʎu/', ca: 'lluna /ˈʎu.nə/' }, f: 'll' },
    { s: 'ɲ', t: 'c', c: 'ñ', es: 'ñ, como en «niño».', ej: { fr: 'agneau /a.ɲo/', it: 'gnocchi /ˈɲɔk.ki/', pt: 'vinho /ˈvi.ɲu/' }, f: 'ñ' },
    { s: 'ŋ', t: 'c', c: 'n de «tengo», sin g', es: 'n nasal formada al fondo de la boca, como la n de «tengo»; la g no se pronuncia.', ej: { de: 'singen /ˈzɪŋən/' }, f: 'ng' },
    { s: 'm', t: 'c', c: 'm', es: 'm.', f: 'm' },
    { s: 'ɱ', t: 'c', c: 'm con los dientes', es: 'm dicha con los dientes sobre el labio inferior (ante f o v).', f: 'm' },
    { s: 'n', t: 'c', c: 'n', es: 'n.', f: 'n' },
    { s: 'j', t: 'c', c: 'y suave', es: 'y suave, como en «hielo» o «ya».', ej: { fr: 'yeux /jø/', de: 'ja /jaː/', it: 'ieri /ˈjɛ.ri/' }, f: 'y' },
    { s: 'ɥ', t: 'c', c: 'ü breve', es: 'ü breve que se une a la vocal siguiente.', ej: { fr: 'huit /ɥit/' }, f: 'ü' },
    { s: 'w', t: 'c', c: 'u breve («hue»)', es: 'u breve que se une a la vocal, como en «huevo».', ej: { fr: 'oui /wi/', it: 'uomo /ˈwɔ.mo/' }, f: 'u' },
    { s: 'ʝ', t: 'c', c: 'y fuerte', es: 'y fuerte, como en «mayo».', f: 'y' },
    { s: 'c', t: 'c', c: 'k contra el paladar', es: 'k pronunciada contra el paladar, casi «ky».', f: 'k' },
    { s: 'ɟ', t: 'c', c: 'g contra el paladar', es: 'g pronunciada contra el paladar, casi «gy».', f: 'gy' },
    { s: 'q', t: 'c', c: 'k del fondo', es: 'k pronunciada muy atrás, en la garganta.', f: 'k' },
    { s: 'ts', t: 'c', c: 'ts', es: 't y s en un solo golpe, como en «tsunami».', ej: { de: 'Zeit /tsaɪt/', it: 'pizza /ˈpit.tsa/' }, f: 'ts' },
    { s: 'dz', t: 'c', c: 'ds', es: 'd y s sonora en un solo golpe.', ej: { it: 'zero /ˈdzɛ.ro/' }, f: 'ds' },
    { s: 'pf', t: 'c', c: 'pf', es: 'p y f en un solo golpe.', ej: { de: 'Pferd /pfeːɐ̯t/' }, f: 'pf' },
    { s: 'tʃ', t: 'c', c: 'ch', es: 'ch, como en «chico».', ej: { it: 'ciao /ˈtʃa.o/', de: 'deutsch /dɔʏtʃ/' }, f: 'ch' },
    { s: 'dʒ', t: 'c', c: 'y fuerte («¡yo!»)', es: 'como una y fuerte al empezar a hablar («¡yo!»).', ej: { it: 'giorno /ˈdʒor.no/' }, f: 'y' },
    { s: 'ʔ', t: 'c', c: 'corte de aire', es: 'golpe de glotis: un corte breve del aire.', f: '' }
  ];
  // Guía del AFI por idioma: los sonidos que más conviene conocer.
  const GUIA = {
    fr: { v: 'i y u e ø o ə ɛ œ ɔ a ɑ', n: 'ɑ̃ ɔ̃ ɛ̃ œ̃', s: 'j ɥ w', c: 'p b t d k ɡ f v s z ʃ ʒ m n ɲ ŋ l ʁ', nota: 'En francés la fuerza recae en la última sílaba de la palabra o del grupo de palabras, y muchas consonantes finales escritas no suenan.' },
    de: { v: 'i ɪ y ʏ u ʊ e ɛ ø œ o ɔ ə ɐ a', d: 'aɪ aʊ ɔʏ', c: 'p b t d k ɡ f v s z ʃ ç x h m n ŋ l ʁ j pf ts tʃ', nota: 'En alemán la ː alarga la vocal y la fuerza suele ir en la primera sílaba de la raíz. b, d y g al final de palabra suenan como p, t y k.' },
    it: { v: 'i e ɛ a ɔ o u', c: 'p b t d k ɡ f v s z ts dz ʃ tʃ dʒ m n ɲ ŋ l ʎ r j w', nota: 'En italiano las consonantes dobles se pronuncian más largas (notte /ˈnɔt.te/), y la e y la o pueden ser abiertas o cerradas.' },
    pt: { v: 'i e ɛ a ɐ ɔ o u ɨ', n: 'ɐ̃ ẽ ĩ õ ũ', c: 'p b t d k ɡ f v s z ʃ ʒ m n ɲ l ɫ ʎ ɾ ʁ j w', nota: 'En portugués las vocales con ~ son nasales, y las vocales sin acento se cierran mucho, sobre todo en Portugal.' },
    nl: { v: 'i ɪ y ʏ u e ø o ə ɛ ɔ ɑ a', d: 'ɛi œy', c: 'p b t d k f v s z x ɣ χ ɦ m n ŋ l r j ʋ', nota: 'En neerlandés la g y la ch suenan como una j raspada; la fuerza suele ir en la primera sílaba.' },
    ca: { v: 'i e ɛ a ə ɔ o u', c: 'p b t d k ɡ f v s z ʃ ʒ tʃ dʒ m n ɲ ŋ l ɫ ʎ ɾ r j w', nota: 'En catalán las vocales sin acento se reducen: a y e suenan /ə/ en el catalán central.' }
  };
  const nfd = (s) => String(s).normalize('NFD').replace(/ç/g, 'ç');
  const BY = new Map(SONIDOS.map((x) => [x.s, x]));
  const BYG = new Map(GEN.map((x) => [nfd(x.s), x]));
  const SIG = Object.fromEntries(SIGNOS.map((x) => [x.s, x]));
  const byLen = (a, b) => b.length - a.length;
  // En inglés no se juntan las africadas de otros idiomas (cats /kæts/ son dos sonidos); en los demás, sí.
  const KEYS_EN = [...new Set([...BY.keys(), ...[...BYG.keys()].filter((k) => !['ts', 'dz', 'pf', 'ɛi', 'œy'].includes(k))])].sort(byLen);
  // Las vocales largas del inglés (iː, eː…) no se usan como claves: en los demás idiomas la ː se lee como «vocal larga».
  const KEYS_GEN = [...new Set([...BYG.keys(), ...SONIDOS.filter((x) => x.t !== 'd' && !x.s.includes('ː')).map((x) => x.s)])].sort(byLen);
  const isEn = (lang) => !lang || lang === 'en';

  /* ───────────── Lectura del AFI ───────────── */
  function clean(ipa) {
    let s = nfd(String(ipa || '').trim()).split(/\s*[,~;]\s*/)[0];
    s = s.replace(/^[/[]+|[/\]]+$/g, '').replace(/[͜͡]/g, '').replace(/[ʰʲʷˠˤ]/g, '').replace(/'/g, 'ˈ');
    return s.trim();
  }
  // lang elige la tabla de sonidos: la del inglés o la de los demás idiomas.
  function tokenize(ipa, lang) {
    const s = clean(ipa); const out = []; let opt = false;
    const en = isEn(lang); const KEYS = en ? KEYS_EN : KEYS_GEN; const A = en ? BY : BYG, B = en ? BYG : BY;
    for (let i = 0; i < s.length;) {
      const ch = s[i]; const prev = out[out.length - 1];
      if (ch === 'ˈ' || ch === 'ˌ' || ch === '.') { out.push({ m: ch === 'ˈ' ? 1 : ch === 'ˌ' ? 2 : 3 }); i++; continue; }
      if (ch === ' ' || ch === '‿' || ch === '-') { out.push({ m: 4 }); i++; continue; }
      if (ch === '(') { opt = true; i++; continue; }
      if (ch === ')') { opt = false; i++; continue; }
      if (ch === '̩' || ch === '̍') { if (prev && !prev.m) { prev.syl = true; prev.v = true; } i++; continue; }
      // ̯ marca una vocal que no forma sílaba: se une a la vecina, como la i de «aire».
      if (ch === '̯') { if (prev && !prev.m && prev.d && prev.d.t === 'v') { prev.v = false; prev.glide = true; } i++; continue; }
      if (ch === 'ː' || ch === 'ˑ') { if (prev && !prev.m) prev.long = true; i++; continue; }
      if (/[̀-ͯ]/.test(ch)) { i++; continue; }
      const key = KEYS.find((k) => s.startsWith(k, i));
      if (key) { const d = A.get(key) || B.get(key); out.push({ s: key, d, v: d.t === 'v' || d.t === 'd', opt }); i += key.length; continue; }
      out.push({ s: ch, d: null, v: false, opt, unk: true }); i++;
    }
    return out;
  }
  // Ataques silábicos posibles en inglés (para cortar las sílabas cuando el diccionario no las marca).
  const ONSETS = new Set('pl pr pj bl br bj tr tw tj dr dw dj kl kr kw kj gl gr gw gj fl fr fj vj θr θw θj ʃr sp st sk sm sn sw sl sf sj mj nj hj lj spl spr spj str stj skr skw skl skj'.split(' '));
  // Y los que añaden otros idiomas (alemán, francés, italiano, portugués…).
  const ONSETS_GEN = new Set([...ONSETS, ...'ʃt ʃp ʃl ʃm ʃn ʃv ʃtr ʃpr kv vl vr pw bw sw zw ps ks pn gn mw nw lw ʒr tsv'.split(' ')]);
  const normOnset = (x) => x.replace(/[ɹʁʀɾ]/g, 'r').replace(/ɡ/g, 'g').replace(/ɫ/g, 'l');
  function validOnset(cs, en = true) {
    if (!cs.length) return true;
    if (cs.some((c) => c.v)) return false;
    if (cs.length === 1) return cs[0].s !== 'ŋ' && cs[0].s !== 'ʔ';
    return (en ? ONSETS : ONSETS_GEN).has(normOnset(cs.map((c) => c.s).join('')));
  }
  // dots=false ignora los puntos del diccionario y corta las sílabas como en castellano (más fácil de leer).
  // merge=true une dos vocales seguidas, sin límite marcado, cuando la segunda es una i o una u breves (diptongo: «mai», «auto»).
  function syllabify(toks, { dots = true, merge = false, en = true } = {}) {
    // mark: 3 = límite de sílaba o acento, 4 = límite de palabra; stressMark: 1 principal, 2 secundario.
    const seq = []; let mark = 0, stress = 0;
    for (const t of toks) {
      if (t.m) {
        if (t.m === 3 && !dots) continue;
        if (t.m === 4) mark = 4; else if (!mark) mark = 3;
        if (t.m === 1 || t.m === 2) stress = t.m;
        continue;
      }
      if (t.opt) continue;
      seq.push({ ...t, mark, stressMark: stress }); mark = 0; stress = 0;
    }
    const V = [];
    seq.forEach((t, k) => {
      if (!t.v) return;
      if (merge && V.length && V[V.length - 1] === k - 1 && !t.mark && !t.long && /^[iuɪʊyʏ]$/.test(t.s)) return;
      V.push(k);
    });
    if (!seq.length) return [];
    if (!V.length) return [{ toks: seq, stress: 0, wb: false }];
    const starts = [0];
    for (let n = 0; n < V.length - 1; n++) {
      const a = V[n], b = V[n + 1]; let cut = -1;
      for (let k = a + 1; k <= b; k++) if (seq[k].mark) { cut = k; break; }
      if (cut < 0) {
        // Entre los dos núcleos puede quedar la segunda vocal de un diptongo: se queda con la sílaba anterior.
        let a2 = a; while (a2 + 1 < b && seq[a2 + 1].v) a2++;
        const cs = seq.slice(a2 + 1, b); let j = 0; while (j < cs.length && !validOnset(cs.slice(j), en)) j++; cut = a2 + 1 + j;
      }
      starts.push(cut);
    }
    return starts.map((s0, n) => {
      const ts = seq.slice(s0, n + 1 < starts.length ? starts[n + 1] : seq.length);
      const st = ts.find((t) => t.stressMark) || null;
      return { toks: ts, stress: st ? st.stressMark : 0, wb: n > 0 && ts[0].mark === 4 };
    });
  }
  const SYL_F = { l: 'el', ɫ: 'el', n: 'en', m: 'em', ɹ: 'er', r: 'er' };
  const escH = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // Idiomas cuyo acento no se marca en el AFI porque siempre cae en el mismo lugar.
  const ACENTO_FIJO = { fr: 'last' };
  // Pronunciación figurada: cómo leer la palabra con letras del castellano, por sílabas y con la sílaba fuerte resaltada.
  function figurada(ipa, lang) {
    const en = isEn(lang);
    const syls = syllabify(tokenize(ipa, lang), en ? { dots: false } : { dots: true, merge: true, en: false });
    if (!syls.length) return null;
    // Francés: sin marcas de acento, la fuerza va en la última sílaba de cada palabra.
    if (ACENTO_FIJO[lang] === 'last' && !syls.some((s) => s.stress)) {
      let n = syls.length - 1; const muda = (sy) => sy.toks.filter((t) => t.v).every((t) => t.s === 'ə');
      if (n > 0 && muda(syls[n])) n--;
      syls[n].stress = 1;
    }
    const flat = syls.flatMap((sy, n) => sy.toks.map((t) => ({ t, n })));
    const L = flat.map(({ t }) => (t.syl ? (SYL_F[t.s] || t.s) : t.unk ? '' : t.d ? t.d.f : ''));
    for (let k = 0; k < flat.length; k++) {
      const t = flat[k].t; const nx = flat[k + 1] ? flat[k + 1].t : null; const nl = L[k + 1] || '';
      if (t.s === 'ŋ' && nx && /^[kɡg]$/.test(nx.s)) L[k] = 'n';
      if ((t.s === 'ɡ' || t.s === 'g') && /^[ei]/.test(nl)) L[k] = 'gu';
      if (t.s === 'k' && !en && /^[ei]/.test(nl)) L[k] = 'qu';
      if (/^[ɹrʁʀɾ]$/.test(t.s) && !t.syl && k > 0 && /r$/.test(L[k - 1]) && flat[k - 1].n === flat[k].n) L[k] = '';
      if (t.s === 'w' && /^u/.test(nl)) L[k] = 'w';
      // Vocal nasal seguida de semivocal (portugués «mão» /ˈmɐ̃w̃/): la n va al final, «maun».
      if (!en && t.d && t.d.t === 'v' && /n$/.test(L[k]) && nx && /^[wj]$/.test(nx.s) && flat[k + 1].n === flat[k].n) { L[k] = L[k].slice(0, -1); L[k + 1] += 'n'; }
      // Consonante doble escrita con dos letras (italiano «figlio» /ˈfiʎ.ʎo/): se escribe una vez, «FI·llo».
      if (!en && nx && t.s === nx.s && /^[ʎɲʃ]$/.test(t.s)) L[k] = '';
    }
    const multi = syls.length > 1;
    const parts = syls.map((sy, n) => ({ txt: flat.map((x, k) => (x.n === n ? L[k] : '')).join(''), stress: sy.stress, wb: sy.wb }));
    const text = parts.map((p, n) => (n ? (p.wb ? ' ' : '·') : '') + (multi && p.stress === 1 ? p.txt.toUpperCase() : p.txt)).join('');
    const html = parts.map((p, n) => (n ? (p.wb ? ' ' : '<span class="sy">·</span>') : '') + (multi && p.stress === 1 ? `<b>${escH(p.txt)}</b>` : multi && p.stress === 2 ? `<u>${escH(p.txt)}</u>` : escH(p.txt))).join('');
    // Para la voz en castellano: cada palabra junta, en minúsculas y con tilde en la sílaba fuerte («kensídering»),
    // así se lee como una palabra y no se deletrea.
    const TILDE = { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', ü: 'ú', ö: 'ó' };
    const wordsV = []; let cur = [];
    parts.forEach((p, n) => { if (n && p.wb) { wordsV.push(cur); cur = []; } cur.push(p); }); wordsV.push(cur);
    const voz = wordsV.map((ws) => ws.map((p) => {
      const t = p.txt.toLowerCase();
      return ws.length > 1 && p.stress === 1 ? t.replace(/[aeiouüö]/, (v) => TILDE[v]) : t;
    }).join('')).join(' ');
    return { text, html, voz, n: syls.length, stress: syls.findIndex((s) => s.stress === 1), syls: parts, fijo: ACENTO_FIJO[lang] || '' };
  }
  // Sonidos que aparecen en la transcripción, en orden y sin repetir, con su explicación.
  function sonidos(ipa, lang) {
    const out = []; const seen = new Set(); let long = false, syl = false;
    for (const t of tokenize(ipa, lang)) {
      if (t.m) { const k = t.m === 1 ? 'ˈ' : t.m === 2 ? 'ˌ' : null; if (k && !seen.has(k)) { seen.add(k); out.push(SIG[k]); } continue; }
      if (t.long) long = true; if (t.syl) syl = true;
      if (t.d && !seen.has(t.s)) { seen.add(t.s); out.push(t.d); }
    }
    if (long) out.push(SIG['ː']); if (syl) out.push(SIG['◌̩']);
    return out;
  }
  // Ficha de un símbolo, para la guía del AFI de un idioma.
  const sonido = (sym, lang) => { const k = nfd(sym); return (isEn(lang) ? BY.get(k) || BYG.get(k) : BYG.get(k) || BY.get(k)) || null; };
  const lastPhoneme = (ipa) => { const t = tokenize(ipa).filter((x) => !x.m && !x.opt); return t.length ? t[t.length - 1].s : ''; };

  /* ───────────── Formas de las palabras ───────────── */
  const IRREG = Object.fromEntries(`went:go gone:go was:be were:be been:be is:be am:be are:be had:have has:have did:do done:do does:do said:say
    made:make took:take taken:take came:come saw:see seen:see knew:know known:know got:get gotten:get gave:give given:give found:find
    thought:think told:tell became:become left:leave felt:feel brought:bring began:begin begun:begin kept:keep held:hold stood:stand
    heard:hear meant:mean met:meet ran:run paid:pay sat:sit spoke:speak spoken:speak lay:lie lain:lie led:lead grew:grow grown:grow
    lost:lose fell:fall fallen:fall sent:send built:build understood:understand drew:draw drawn:draw broke:break broken:break
    spent:spend rose:rise risen:rise drove:drive driven:drive bought:buy wore:wear worn:wear chose:choose chosen:choose sought:seek
    threw:throw thrown:throw caught:catch dealt:deal won:win forgot:forget forgotten:forget sold:sell fought:fight hid:hide hidden:hide
    flew:fly flown:fly ate:eat eaten:eat wrote:write written:write rode:ride ridden:ride shook:shake shaken:shake slept:sleep swam:swim
    swum:swim sang:sing sung:sing drank:drink drunk:drink woke:wake woken:wake struck:strike hung:hang dug:dig fed:feed fled:flee
    bit:bite bitten:bite blew:blow blown:blow froze:freeze frozen:freeze tore:tear torn:tear wept:weep swept:sweep crept:creep
    knelt:kneel leapt:leap lit:light shone:shine shot:shoot sank:sink sunk:sink stole:steal stolen:steal stuck:stick taught:teach
    sprang:spring sprung:spring bent:bend lent:lend wound:wind fought:fight bore:bear borne:bear children:child men:man women:woman
    feet:foot teeth:tooth mice:mouse geese:goose people:person better:good best:good worse:bad worst:bad`.trim().split(/\s+/).map((x) => x.split(':')));
  // Formas base posibles de una palabra inglesa (para buscarla en el diccionario).
  function lemmas(word) {
    const w = String(word || '').toLowerCase().replace(/’/g, "'").replace(/'s$/, '');
    const out = [w]; const add = (x) => { if (x && x.length >= 2 && !out.includes(x)) out.push(x); };
    if (IRREG[w]) add(IRREG[w]);
    if (/ies$/.test(w)) add(w.slice(0, -3) + 'y');
    if (/ied$/.test(w)) add(w.slice(0, -3) + 'y');
    if (/ing$/.test(w) && w.length > 5) { const b = w.slice(0, -3); add(b); add(b + 'e'); if (/([b-df-hj-np-tv-z])\1$/.test(b)) add(b.slice(0, -1)); }
    if (/ed$/.test(w) && w.length > 4) { const b = w.slice(0, -2); add(b); add(w.slice(0, -1)); if (/([b-df-hj-np-tv-z])\1$/.test(b)) add(b.slice(0, -1)); }
    if (/(?:ses|xes|zes|ches|shes)$/.test(w)) add(w.slice(0, -2));
    if (/s$/.test(w) && !/ss$/.test(w) && w.length > 3) add(w.slice(0, -1));
    if (/er$/.test(w) && w.length > 4) { add(w.slice(0, -2)); add(w.slice(0, -1)); }
    if (/est$/.test(w) && w.length > 5) { add(w.slice(0, -3)); add(w.slice(0, -2)); }
    if (/ly$/.test(w) && w.length > 4) { add(w.slice(0, -2)); if (/ily$/.test(w)) add(w.slice(0, -3) + 'y'); }
    return out;
  }
  const VOICELESS = new Set(['p', 'k', 'f', 'θ', 's', 'ʃ', 'tʃ', 'h']);
  const SIBILANT = new Set(['s', 'z', 'ʃ', 'ʒ', 'tʃ', 'dʒ']);
  // Si el diccionario solo tiene la forma base, deduce cómo suena la terminación (-ed, -s, -ing…).
  function inflexion(form, base, ipaBase) {
    const f = String(form).toLowerCase(); const b = String(base).toLowerCase();
    if (!ipaBase || f === b || IRREG[f]) return null;
    const last = lastPhoneme(ipaBase); let add = '', es = '';
    if (/ing$/.test(f) && !/ing$/.test(b)) { add = 'ɪŋ'; es = 'La terminación -ing suena /ɪŋ/: «ing», sin pronunciar la g.'; }
    else if (/ed$/.test(f)) {
      if (last === 't' || last === 'd') { add = 'ɪd'; es = 'La terminación -ed suena /ɪd/ («id»): añade una sílaba porque la base termina en /t/ o /d/.'; }
      else if (VOICELESS.has(last)) { add = 't'; es = 'La terminación -ed suena /t/, sin sílaba nueva, porque la base termina en un sonido sordo.'; }
      else { add = 'd'; es = 'La terminación -ed suena /d/, sin sílaba nueva.'; }
    } else if (/s$/.test(f)) {
      if (SIBILANT.has(last)) { add = 'ɪz'; es = 'La terminación -s o -es suena /ɪz/ («is»): añade una sílaba.'; }
      else if (VOICELESS.has(last) || last === 't') { add = 's'; es = 'La terminación -s suena /s/.'; }
      else { add = 'z'; es = 'La terminación -s suena /z/, una s sonora.'; }
    } else if (/est$/.test(f)) { add = 'ɪst'; es = 'La terminación -est suena /ɪst/.'; }
    else if (/er$/.test(f)) { add = 'ə'; es = 'La terminación -er suena /ə/, una vocal débil (en EE. UU., /ɚ/).'; }
    else if (/ly$/.test(f)) { add = 'li'; es = 'La terminación -ly suena /li/.'; }
    if (!add) return null;
    return { ipa: '/' + clean(ipaBase) + add + '/', es };
  }

  /* ───────────── Listas para elegir palabras clave ───────────── */
  // Palabras muy frecuentes que no se proponen como clave (salvo que tengan varios sentidos o sean falsos amigos).
  const COMMON = new Set(`about above across act actually add after again against age ago agree air almost alone along already although
    always among another answer anyone anything appear area arm around ask asked away baby back bad bag ball bar base bear beat beautiful
    became become bed began begin beginning behind believe best better between big bit black blood blue board boat body book born both boy
    bring brother brought build business buy call called came car care carry case catch cause certain chair chance change child children
    city class clear close cold colour color come comes coming common company complete consider continue could country couple course cover
    cut dark daughter day days dead deal dear death decide deep did die different difficult dinner direction does dog done door draw
    dream drive drop during early earth easy eat else end enough even evening ever every everyone everything example eye eyes face fact
    fall family far father fear feel feeling feet felt few fight figure fill final find fine finger finish fire fish five floor fly follow
    food foot form forward found four free friend friends front full game garden gave general get gets getting girl give given glass go
    god goes going gone good got great green ground group grow hair half hall hand hands happen happened happy hard head hear heard heart
    heavy held help here high hill himself hold home hope horse hot hour hours house however human hundred idea important inside instead
    interest itself job join keep kept king knew know known lady land language large late later laugh lay lead learn least leave left less
    letter life like line list listen live long look looked looking lose lost lot loud love low made main make making man many matter maybe
    meet men might minute minutes moment money month more morning most mother mouth move moved much music name near nearly need never
    new next nice night none north nothing notice number often oh old once one only open order others outside own page paper part party
    pass past pay people perhaps person picture piece place plan play please point poor possible power pretty problem pull put queen
    question quick quickly quite rather reach read ready real really reason red remember rest return river road room round run said same
    saw say saying school sea second see seem seemed seen sent set seven several short shout show side simple sing sir sit six size sleep
    slowly small soft someone something sometimes son soon sorry sound south speak stand start state stay step stop story street strong
    study sun sure table take taken talk tell ten thank thing things think third thought three told took top toward towards town tree tried
    true try trying turn turned twenty under understand until use usually voice wait walk wall want war warm water week went white whole
    why wide wife wind window wish within without woman women word words work world write year years yes yet young tell tired along
    chapter sister page pages part chapters minute`.trim().split(/\s+/));
  // Palabras arcaicas o propias del registro literario.
  const ARCAICAS = new Map(Object.entries({
    thee: 'te, a ti (arcaico)', thou: 'tú (arcaico)', thy: 'tu (arcaico)', thine: 'tuyo (arcaico)', ye: 'vosotros (arcaico)',
    hath: 'tiene (arcaico, = has)', doth: 'hace (arcaico, = does)', ere: 'antes de (literario)', whilst: 'mientras (británico, formal)',
    oft: 'a menudo (literario)', nay: 'no; más aún (arcaico)', aye: 'sí (arcaico o náutico)', yonder: 'aquel, allá (arcaico)',
    hither: 'hacia aquí (arcaico)', thither: 'hacia allí (arcaico)', whither: 'adónde (arcaico)', whence: 'de dónde (literario)',
    wherefore: 'por qué (arcaico)', betwixt: 'entre (arcaico)', amongst: 'entre (británico, formal)', unto: 'a, hacia (arcaico)',
    'o\'er': 'sobre (poético, = over)', "e'en": 'incluso (poético, = even)', "ne'er": 'nunca (poético, = never)', methinks: 'me parece (arcaico)',
    perchance: 'quizá (literario)', anon: 'pronto, en seguida (arcaico)', forsooth: 'en verdad (arcaico)', alas: '¡ay!, por desgracia (literario)',
    "shan't": 'no + futuro (británico, = shall not)', "'tis": 'es (poético, = it is)', "'twas": 'era (poético, = it was)', fain: 'con gusto (arcaico)',
    nigh: 'cerca, casi (literario)', thereupon: 'acto seguido (formal)', whereupon: 'tras lo cual (formal)', hence: 'de ahí, por eso (formal)'
  }));

  /* ───────────── Diccionarios en línea ───────────── */
  const REG = { us: 'EE. UU.', uk: 'R. U.', au: 'Australia', ca: 'Canadá', ie: 'Irlanda', nz: 'N. Zelanda' };
  const WIKT = { en: 'English', fr: 'French', de: 'German', it: 'Italian', pt: 'Portuguese', es: 'Spanish', nl: 'Dutch', ca: 'Catalan', la: 'Latin', ru: 'Russian', uk: 'Ukrainian', pl: 'Polish', el: 'Greek', tr: 'Turkish', sv: 'Swedish', ar: 'Arabic', he: 'Hebrew', hi: 'Hindi', zh: 'Chinese', ja: 'Japanese', ko: 'Korean' };
  async function getJSON(url, ms = 9000) {
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), ms);
    try { const r = await fetch(url, { signal: ac.signal }); return { status: r.status, ok: r.ok, j: r.ok ? await r.json() : null }; }
    finally { clearTimeout(t); }
  }
  const dictCache = new Map();
  function fromDictApi(w) {
    const k = String(w).toLowerCase();
    if (!dictCache.has(k)) { const p = fetchDictApi(k); dictCache.set(k, p); p.catch(() => dictCache.delete(k)); }
    return dictCache.get(k);
  }
  // Forma base que reconoce el diccionario (considering → consider, making → make), sin contar la palabra misma.
  const lemCache = new Map();
  function lemma(word) {
    const w = String(word || '').toLowerCase().replace(/’/g, "'");
    if (!lemCache.has(w)) {
      lemCache.set(w, (async () => {
        for (const c of lemmas(w).slice(1, 4)) { try { if (await fromDictApi(c)) return c; } catch { return null; } }
        return null;
      })());
    }
    return lemCache.get(w);
  }
  async function fetchDictApi(w) {
    const r = await getJSON('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(w));
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`el diccionario respondió con el error ${r.status}`);
    const j = r.j; if (!Array.isArray(j) || !j.length) return null;
    const ipas = []; const audios = [];
    for (const e of j) {
      for (const p of (e.phonetics || [])) {
        const m = /-(us|uk|au|ca|ie|nz)\.mp3$/i.exec(p.audio || ''); const reg = m ? REG[m[1].toLowerCase()] : '';
        if (p.text && !ipas.some((x) => x.ipa === p.text && (x.reg === reg || !reg))) ipas.push({ ipa: p.text, reg });
        if (p.audio && !audios.some((a) => a.url === p.audio)) audios.push({ url: p.audio, reg });
      }
      if (e.phonetic && !ipas.some((x) => x.ipa === e.phonetic)) ipas.push({ ipa: e.phonetic, reg: '' });
    }
    // Si una transcripción sin región coincide con otra que sí la tiene, se queda la que la tiene.
    const uniq = ipas.filter((x, k) => !(x.reg === '' && ipas.some((y, q) => q !== k && y.ipa === x.ipa && y.reg)));
    const meanings = j.flatMap((e) => e.meanings || []).map((m) => ({ pos: m.partOfSpeech, defs: (m.definitions || []).slice(0, 6).map((d) => ({ gloss: d.definition, example: d.example || '' })) }));
    return { word: j[0].word, ipas: uniq.slice(0, 4), audios: audios.slice(0, 3), meanings, src: 'Free Dictionary API' };
  }
  async function fromWiktionary(w, lang) {
    const name = WIKT[lang]; if (!name) return null;
    const r = await getJSON(`https://en.wiktionary.org/w/api.php?action=parse&format=json&origin=*&prop=text&redirects=1&page=${encodeURIComponent(w)}`, 12000);
    if (!r.ok || !r.j || !r.j.parse) return null;
    const doc = new DOMParser().parseFromString(r.j.parse.text['*'], 'text/html');
    const h = doc.getElementById(name); if (!h) return null;
    const start = h.closest('.mw-heading') || h;
    const ipas = []; const audios = []; let formOf = '';
    for (let n = start.nextElementSibling; n && !(n.matches('.mw-heading2') || n.tagName === 'H2'); n = n.nextElementSibling) {
      // «Forma de»: posa → poser, nahm → nehmen (para buscar la transcripción de la forma base si falta la de la forma).
      if (!formOf) for (const a of n.querySelectorAll('.form-of-definition-link a[href^="/wiki/"], .form-of-definition a[href^="/wiki/"]')) {
        const h = decodeURIComponent(a.getAttribute('href') || ''); if (/^\/wiki\/[A-Z][a-z]+:/.test(h)) continue;
        const t = a.textContent.trim(); if (t && t.toLowerCase() !== w.toLowerCase()) { formOf = t; break; }
      }
      for (const li of n.querySelectorAll('li')) {
        const lab = li.textContent;
        const reg = /General American|\bUS\b|North American/.test(lab) ? 'EE. UU.' : /Received Pronunciation|\bUK\b|British/.test(lab) ? 'R. U.' : '';
        const ip = li.querySelector('.IPA');
        if (ip && /^[/[]/.test(ip.textContent.trim()) && !ipas.some((x) => x.ipa === ip.textContent.trim())) ipas.push({ ipa: ip.textContent.trim(), reg });
        const src = li.querySelector('audio source[src$=".mp3"], audio source[type="audio/mpeg"], audio source');
        if (src && src.getAttribute('src')) { let u = src.getAttribute('src'); if (u.startsWith('//')) u = 'https:' + u; if (!audios.some((a) => a.url === u)) audios.push({ url: u, reg }); }
      }
    }
    if (!ipas.length && !audios.length && !formOf) return null;
    return { word: w, ipas: ipas.filter((x) => x.ipa.startsWith('/')).concat(ipas.filter((x) => !x.ipa.startsWith('/'))).slice(0, 4), audios: audios.slice(0, 2), meanings: [], formOf, src: 'Wiktionary' };
  }
  const cache = new Map();
  // Busca la pronunciación de una palabra: primero tal cual, después sus formas base.
  function pron(word, lang = 'en') {
    const w = String(word || '').trim(); const key = lang + '|' + w.toLowerCase();
    if (!w) return Promise.resolve(null);
    if (cache.has(key)) return cache.get(key);
    const p = (async () => {
      // Artículos y pronombres apostrofados (l’attention, dell’anima, qu’il): se busca también la palabra sin ellos.
      const el = lang !== 'en' ? (w.match(/^\p{L}{1,7}['’](\p{L}{2,}.*)$/u) || [])[1] : '';
      const cands = lang === 'en' ? lemmas(w) : [...new Set([w.toLowerCase(), el && el.toLowerCase()].filter(Boolean))];
      let err = null;
      if (lang === 'en') {
        for (const c of cands.slice(0, 4)) {
          try { const d = await fromDictApi(c); if (d && (d.ipas.length || d.audios.length)) return { ...d, base: c, form: w }; }
          catch (e) { err = e; break; }
        }
      }
      const tries = [...new Set(/^\p{Lu}/u.test(w) ? [w, w.toLowerCase(), ...cands] : [w.toLowerCase(), w, ...cands])].slice(0, el ? 4 : 3);
      let audioOnly = null;
      for (const c of tries) {
        try {
          const d = await fromWiktionary(c, lang); if (!d) continue;
          if (d.ipas.length) return { ...d, base: c.toLowerCase(), form: w };
          // Forma conjugada sin transcripción: la de su forma base, con el audio de la forma si lo hay.
          if (d.formOf) {
            const b = await fromWiktionary(d.formOf, lang);
            if (b && b.ipas.length) return { ...b, audios: d.audios.length ? d.audios : b.audios, formAudio: d.audios.length > 0, base: d.formOf.toLowerCase(), form: w };
          }
          if (d.audios.length && !audioOnly) audioOnly = { ...d, base: c.toLowerCase(), form: w };
        } catch (e) { err = err || e; }
      }
      if (audioOnly) return audioOnly;
      if (err) throw err;
      return null;
    })();
    p.catch(() => cache.delete(key));
    cache.set(key, p);
    return p;
  }

  /* Palabras inglesas que se pronuncian distinto según su función en la oración (heterónimos).
     Cada una tiene dos lecturas, [AFI, castellano, función]. contexto() elige la lectura (0 o 1) por las palabras vecinas. */
  const DET = new Set("the a an this that these those my your his her its our their no every each some any another such one".split(' '));
  const MOD = new Set("to will would can could shall should may might must do does did don't didn't won't can't cannot couldn't wouldn't shouldn't let please i'll you'll we'll they'll he'll she'll".split(' '));
  const SUJ = new Set('i you we they he she it who'.split(' '));
  const SER = new Set('am is are was were be been being seem seemed seems seeming look looked looks feel felt feels become became remain remained'.split(' '));
  const PERF = new Set("had has have having i've you've we've they've he's she's it's i'd you'd he'd she'd we'd they'd".split(' '));
  const PREP = new Set('of in on for with by from at into about without under over through'.split(' '));
  const GRADO = ['very', 'so', 'too', 'quite', 'as', 'how', 'more', 'most'];
  const SALTA = new Set('not never also just always only still even often really ever soon'.split(' '));
  const NV = (n, v, nEs, vEs) => ({ L: [[n, nEs, 'sustantivo'], [v, vEs, 'verbo']], r: 'nv' });
  const HETER = {
    record: NV('/ˈɹɛkɚd/', '/ɹɪˈkɔɹd/', 'registro, disco, récord', 'grabar, registrar'),
    present: NV('/ˈpɹɛzənt/', '/pɹɪˈzɛnt/', 'regalo; presente, actual', 'presentar, ofrecer'),
    object: NV('/ˈɑbdʒɛkt/', '/əbˈdʒɛkt/', 'objeto', 'objetar, oponerse'),
    project: NV('/ˈpɹɑdʒɛkt/', '/pɹəˈdʒɛkt/', 'proyecto', 'proyectar'),
    permit: NV('/ˈpɝmɪt/', '/pɚˈmɪt/', 'permiso', 'permitir'),
    produce: NV('/ˈpɹoʊdus/', '/pɹəˈdus/', 'productos del campo', 'producir'),
    desert: NV('/ˈdɛzɚt/', '/dɪˈzɝt/', 'desierto', 'abandonar, desertar'),
    conduct: NV('/ˈkɑndʌkt/', '/kənˈdʌkt/', 'conducta', 'dirigir, conducir'),
    contract: NV('/ˈkɑntɹækt/', '/kənˈtɹækt/', 'contrato', 'contraer'),
    increase: NV('/ˈɪnkɹis/', '/ɪnˈkɹis/', 'aumento', 'aumentar'),
    decrease: NV('/ˈdikɹis/', '/dɪˈkɹis/', 'disminución', 'disminuir'),
    subject: NV('/ˈsʌbdʒɪkt/', '/səbˈdʒɛkt/', 'tema; súbdito', 'someter'),
    suspect: NV('/ˈsʌspɛkt/', '/səˈspɛkt/', 'sospechoso', 'sospechar'),
    rebel: NV('/ˈɹɛbəl/', '/ɹɪˈbɛl/', 'rebelde', 'rebelarse'),
    conflict: NV('/ˈkɑnflɪkt/', '/kənˈflɪkt/', 'conflicto', 'chocar, estar en conflicto'),
    contest: NV('/ˈkɑntɛst/', '/kənˈtɛst/', 'concurso, contienda', 'disputar, impugnar'),
    convict: NV('/ˈkɑnvɪkt/', '/kənˈvɪkt/', 'presidiario', 'condenar'),
    export: NV('/ˈɛkspɔɹt/', '/ɪkˈspɔɹt/', 'exportación', 'exportar'),
    import: NV('/ˈɪmpɔɹt/', '/ɪmˈpɔɹt/', 'importación', 'importar'),
    insult: NV('/ˈɪnsʌlt/', '/ɪnˈsʌlt/', 'insulto', 'insultar'),
    progress: NV('/ˈpɹɑɡɹɛs/', '/pɹəˈɡɹɛs/', 'progreso', 'progresar, avanzar'),
    protest: NV('/ˈpɹoʊtɛst/', '/pɹəˈtɛst/', 'protesta', 'protestar'),
    refuse: NV('/ˈɹɛfjus/', '/ɹɪˈfjuz/', 'basura, desperdicios', 'negarse, rechazar'),
    house: NV('/haʊs/', '/haʊz/', 'casa', 'alojar, albergar'),
    excuse: NV('/ɪkˈskjus/', '/ɪkˈskjuz/', 'excusa', 'disculpar'),
    content: { L: [['/ˈkɑntɛnt/', 'contenido', 'sustantivo'], ['/kənˈtɛnt/', 'contento, satisfecho', 'adjetivo']], r: 'nadj' },
    perfect: { L: [['/ˈpɝfɪkt/', 'perfecto', 'adjetivo'], ['/pɚˈfɛkt/', 'perfeccionar', 'verbo']], r: 'adjv' },
    separate: { L: [['/ˈsɛpɚət/', 'separado, distinto', 'adjetivo'], ['/ˈsɛpəɹeɪt/', 'separar', 'verbo']], r: 'adjv' },
    read: { L: [['/ɹid/', 'leer (presente)', 'presente'], ['/ɹɛd/', 'leyó, leído (pasado)', 'pasado']], r: 'read' },
    live: { L: [['/lɪv/', 'vivir', 'verbo'], ['/laɪv/', 'vivo, en directo', 'adjetivo']], r: 'live' },
    lead: { L: [['/lid/', 'guiar, llevar', 'verbo'], ['/lɛd/', 'plomo', 'sustantivo (metal)']], r: 'lead' },
    tear: { L: [['/tɪɹ/', 'lágrima', 'sustantivo'], ['/tɛɹ/', 'rasgar; rasgón', 'verbo']], r: 'tear' },
    wind: { L: [['/wɪnd/', 'viento', 'sustantivo'], ['/waɪnd/', 'enrollar, dar cuerda; serpentear', 'verbo']], r: 'wind' },
    close: { L: [['/kloʊz/', 'cerrar', 'verbo'], ['/kloʊs/', 'cerca, cercano', 'adjetivo o adverbio']], r: 'close' },
    use: { L: [['/juz/', 'usar', 'verbo'], ['/jus/', 'uso, utilidad', 'sustantivo']], r: 'use' },
    minute: { L: [['/ˈmɪnɪt/', 'minuto', 'sustantivo'], ['/maɪˈnut/', 'diminuto, minucioso', 'adjetivo']], r: 'minute' },
    wound: { L: [['/wund/', 'herida; herir', 'sustantivo o verbo «herir»'], ['/waʊnd/', 'enrolló, serpenteó (pasado de «wind»)', 'pasado de «wind»']], r: 'wound' }
  };
  // Formas con -s: el plural del sustantivo o la 3.ª persona del verbo.
  const CON_S = Object.fromEntries(Object.keys(HETER).filter((b) => b !== 'wound').map((b) => [b + 's', b]));
  // Formas en -ed / -ing de los pares sustantivo-verbo: siempre verbo (recorded, presenting…).
  function verbForm(w) {
    for (const b of Object.keys(HETER)) {
      if (HETER[b].r !== 'nv') continue;
      const st = b.replace(/e$/, '');
      if (w === st + 'ed' || w === b + 'd' || w === st + 'ing') return b;
    }
    return '';
  }
  function contexto(word, before, after, par) {
    const w = String(word || '').toLowerCase().replace(/’/g, "'");
    if (w === 'used' && after[0] === 'to') return { ipa: '/just/', es: 'solía (used to)', fn: 'verbo', why: '«used to» (solía) se dice /just/, con s sorda' };
    const vf = HETER[w] || CON_S[w] ? '' : verbForm(w);
    if (vf) return { base: vf, pick: 1, e: HETER[vf], why: `la terminación «${w.slice(vf.replace(/e$/, '').length)}» indica que es verbo` };
    const base = HETER[w] ? w : CON_S[w] || ''; if (!base) return null;
    const e = HETER[base]; const bf = before.slice(); while (bf.length && SALTA.has(bf[bf.length - 1])) bf.pop();
    const p1 = bf[bf.length - 1] || '', p2 = bf[bf.length - 2] || '', n1 = after[0] || '';
    const plural = w !== base;
    const par0 = (par || '').toLowerCase();
    const R = (pick, why) => ({ base, pick, e, why });
    const nominal = DET.has(p1) || PREP.has(p1) || (DET.has(p2) && !MOD.has(p1) && !SUJ.has(p1));
    const verbal = MOD.has(p1) || (SUJ.has(p1) && !plural) || PERF.has(p1);
    switch (e.r) {
      case 'nv':
        if (base === 'excuse' && n1 === 'me') return R(1, '«excuse me» es el verbo «disculpar»');
        if (nominal) return R(0, `va después de «${DET.has(p1) || PREP.has(p1) ? p1 : p2}», así que es sustantivo`);
        if (verbal) return R(1, `va después de «${p1}», así que es verbo`);
        if (DET.has(n1)) return R(1, `lo sigue «${n1}»: es un verbo con su complemento`);
        if (plural) return R(0, 'es un plural, así que es sustantivo');
        return null;
      case 'nadj':
        if (SER.has(p1) || GRADO.includes(p1) || p1 === 'perfectly' || n1 === 'with') return R(1, 'va con un verbo como «be» o «seem»: es el adjetivo «contento»');
        if (nominal || plural) return R(0, 'es sustantivo');
        return null;
      case 'adjv':
        if (MOD.has(p1) || (SUJ.has(p1) && !plural)) return R(1, `va después de «${p1}», así que es verbo`);
        if (DET.has(p1) || SER.has(p1) || GRADO.includes(p1) || ['two', 'three', 'four'].includes(p1)) return R(0, `va después de «${p1}», así que es adjetivo`);
        return null;
      case 'read':
        if (w === 'reads') return R(0, '«reads» es presente');
        if (MOD.has(p1)) return R(0, `va después de «${p1}»: presente o infinitivo`);
        if (PERF.has(p1) || SER.has(p1)) return R(1, `va después de «${p1}»: participio pasado`);
        if (/\b(was|were|had|said|did|went|came|thought|looked)\b/.test(par0)) return R(1, 'el pasaje narra en pasado: «read» es casi seguro el pasado');
        return null;
      case 'live':
        if (w === 'lives') return DET.has(p1) ? { ipa: '/laɪvz/', es: 'vidas', fn: 'plural de «life»', why: `va después de «${p1}»: es el plural de «life»` } : R(0, '«lives» es el verbo «vivir»');
        if (MOD.has(p1) || SUJ.has(p1) || PERF.has(p1) || p1 === 'where') return R(0, `va después de «${p1}», así que es el verbo «vivir»`);
        if (DET.has(p1) || SER.has(p1) || ['broadcast', 'music', 'show', 'wire', 'coals', 'animal', 'animals', 'bait'].includes(n1)) return R(1, 'aquí es el adjetivo «vivo»');
        return null;
      case 'lead':
        if (p1 === 'of' || ['pipe', 'pipes', 'pencil', 'pencils', 'weight', 'soldier', 'soldiers', 'poisoning', 'shot', 'roof'].includes(n1) || /\bheavy as\b/.test(par0)) return R(1, 'se refiere al metal');
        if (MOD.has(p1) || SUJ.has(p1) || DET.has(n1) || n1 === 'to' || w === 'leads') return R(0, 'aquí es el verbo «guiar, llevar»');
        if (DET.has(p1)) return R(0, '«the lead» es la delantera o la pista, que también se dice /lid/');
        return null;
      case 'tear':
        if (MOD.has(p1) || ['up', 'down', 'off', 'apart', 'open'].includes(n1)) return R(1, 'aquí es el verbo «rasgar»');
        if (w === 'tears' || /\b(eyes?|cry|cried|crying|wept|weep|weeping|cheeks?|sob|sobbed)\b/.test(par0)) return R(0, 'el pasaje habla de llanto: es «lágrima»');
        if (DET.has(p1)) return R(1, '«a tear» sin llanto en el pasaje suele ser un rasgón');
        return null;
      case 'wind':
        if (MOD.has(p1) || ['up', 'down', 'round', 'around', 'it', 'its'].includes(n1)) return R(1, 'aquí es el verbo «enrollar, dar cuerda»');
        if (DET.has(p1) || PREP.has(p1) || w === 'winds') return R(0, 'aquí es el sustantivo «viento»');
        return R(0, 'lo más habitual es «viento»');
      case 'close':
        if (['to', 'by', 'behind', 'together', 'enough', 'at'].includes(n1) || GRADO.includes(p1) || SER.has(p1)) return R(1, n1 === 'to' || n1 === 'by' ? `«close ${n1}» es «cerca de»` : 'aquí es «cerca, cercano»');
        if (MOD.has(p1) || SUJ.has(p1) || DET.has(n1) || w === 'closes') return R(0, 'aquí es el verbo «cerrar»');
        if (DET.has(p1)) return R(0, '«the close» es el final o el cierre, y se dice /kloʊz/');
        return null;
      case 'use':
        if (DET.has(p1) || PREP.has(p1) || ['no', 'any', 'much', 'little'].includes(p1)) return R(1, `va después de «${p1}»: es el sustantivo «uso»`);
        if (MOD.has(p1) || SUJ.has(p1) || DET.has(n1)) return R(0, 'aquí es el verbo «usar»');
        return null;
      case 'minute':
        if (['very', 'so', 'most', 'quite'].includes(p1)) return R(1, `va después de «${p1}»: es el adjetivo «diminuto, minucioso»`);
        if (['particles', 'details', 'detail', 'quantities', 'amount', 'traces', 'examination'].includes(n1)) return R(1, `va antes de «${n1}»: es el adjetivo «diminuto, minucioso»`);
        return R(0, 'es «minuto»');
      case 'wound':
        if (DET.has(p1) || p1 === 'deep') return R(0, 'aquí es «herida»');
        if (['up', 'round', 'around', 'its', 'down', 'through', 'along'].includes(n1) || /\b(road|path|river|stream|clock|watch|rope|thread)\b/.test(par0)) return R(1, 'aquí es el pasado de «wind» (enrollar, serpentear)');
        if (SER.has(p1) || PERF.has(p1)) return R(0, '«was wounded» o «had wounded»: es «herir»');
        return null;
    }
    return null;
  }
  // Pronunciación que pide el contexto: { ipa, es, fn, why, alt: { ipa, es, fn } | null, fig }.
  function pronContexto(word, sent, ci, par) {
    const toks = (t) => t.toLowerCase().replace(/’/g, "'").match(/[\p{L}']+/gu) || [];
    const before = toks(sent.slice(0, ci)), after = toks(sent.slice(ci)).slice(1);
    const c = contexto(word, before, after, par); if (!c) return null;
    let out;
    if (c.e) {
      const [ipa, es, fn] = c.e.L[c.pick]; const a = c.e.L[1 - c.pick];
      const w = String(word).toLowerCase();
      // Plurales y formas con -s: se añade la terminación (/z/ o /s/) a la transcripción.
      const suf = w !== c.base && /s$/.test(w) && !/(ed|ing)$/.test(w) ? (/[ptkfθ]\/$/.test(ipa) ? 's' : /[szʃʒ]\/$/.test(ipa) || /(tʃ|dʒ)\/$/.test(ipa) ? 'ɪz' : 'z') : '';
      const addS = (x) => (suf ? x.replace(/\/$/, suf + '/') : x);
      out = { ipa: addS(ipa), es, fn, why: c.why, alt: { ipa: addS(a[0]), es: a[1], fn: a[2] }, base: c.base };
      if (/(ed|ing)$/.test(w)) { out.ipa = ''; out.alt = null; out.note = `Como verbo, la fuerza va donde en «${c.base}» ${c.e.L[1][0]}.`; }
    } else out = { ...c, alt: null };
    out.fig = out.ipa ? figurada(out.ipa, 'en') : null;
    out.figAlt = out.alt ? figurada(out.alt.ipa, 'en') : null;
    return out;
  }

  window.LB_PRON = { SONIDOS, SIGNOS, GEN, GUIA, sonido, clean, tokenize, syllabify, figurada, sonidos, lemmas, lemma, inflexion, pron, pronContexto, HETER, COMMON, ARCAICAS, IRREG, isEn };
})();
