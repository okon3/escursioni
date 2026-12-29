# Il mondo che ho visto a piedi

Tutte le mie camminate, disegnate insieme su una mappa.

**[okon3.github.io/escursioni](https://okon3.github.io/escursioni/)**

![La storia si disegna da sola: i sentieri compaiono uno dopo l'altro, prima su tutte le Alpi e l'Appennino, poi da vicino, mentre a destra si riempie una barra per ogni uscita](docs/storia.webp)

L'orologio registra ogni escursione, e poi le tracce restano in un'app, una alla volta. Io volevo vederle insieme: dove sono stato, dove torno sempre, cosa mi manca. Qui il mondo è in bianco e nero e prende colore solo dove ho camminato.

*In English: all my hikes, drawn on one map. The world is black and white and takes colour only where I've walked. Take the idea and the code, use your own tracks, and credit me.*

<p align="center">
  <img src="docs/telefono.webp" width="32%" alt="La mappa sul telefono, con il diario che scorre in basso">
  <img src="docs/telefono-autunno.webp" width="32%" alt="Solo le uscite d'autunno: il terreno diventa arancione">
  <img src="docs/telefono-uscita.webp" width="32%" alt="Un'uscita aperta: il sentiero, le cime attorno e il profilo delle quote">
</p>

## Cosa ci trovi

**La storia.** All'apertura i sentieri si disegnano uno dopo l'altro, dal primo all'ultimo. "Rivedi" la ripete con più calma.

**I posti dove torno.** Un sentiero fatto una volta è rosso e sottile. Più ci passo, più diventa largo e scuro. Se lo tocchi ti dice quante volte e quando.

**Il diario.** Una barra per ogni uscita, lunga quanto i chilometri e del colore della stagione. I record stanno accanto alla loro barra: la più lunga, la più alta, il viaggio più lungo, la cima dove torno sempre.

**Le stagioni.** L'inverno, la primavera, l'estate e l'autunno hanno ognuno il loro terreno. D'estate salgo più in alto, in primavera resto più in basso.

![Una salita al Piz Boè: il sentiero in rosso sul terreno delle Dolomiti, con cime, rifugi e passi, e a sinistra il profilo](docs/dolomiti.webp)

## Come funziona

È una pagina statica: JavaScript semplice e WebGL 2, senza framework, senza compilazione e senza server.

1. **Pulire.** Il GPS sbaglia. I punti impossibili si scartano, e dove manca un pezzo la linea si interrompe invece di inventarlo ([`tracks.mjs`](tools/tracks.mjs)).
2. **Contare.** Per ogni punto, ogni 12 metri, si contano i giorni diversi in cui sono passato a meno di 32 metri da lì. Anni di camminate stanno in un file più piccolo di una foto ([`build-data.mjs`](tools/build-data.mjs)).
3. **Colorare.** Il terreno vero, misurato dal satellite, prende le tinte di un atlante attorno ai sentieri e svanisce nel bianco e nero appena ci si allontana ([`terreno.js`](site/codice/terreno.js)).
4. **Dare i nomi.** Cime, rifugi, passi e paesi hanno un'importanza, e compaiono quando attorno c'è posto ([`nomi.js`](site/codice/nomi.js)).

I dettagli, con le scelte e i loro limiti, stanno in [Come sono fatti i conti](docs/come-sono-fatti-i-conti.md).

## Rifarlo con le tue tracce

Serve [Node](https://nodejs.org) 22 o più recente.

```
git clone https://github.com/okon3/escursioni.git
cd escursioni
npm install
```

1. **Le tracce.** Se usi Garmin, crea una chiave della [Personal API](https://developer.garmin.com/gc-developer-program/personal/personal-api/) e scrivila in un file `.env`, come `GARMIN_PERSONAL_API_KEY=...`. Se usi altro, riscrivi [`fetch-data.mjs`](tools/fetch-data.mjs): i file GPX e FIT li legge già.
2. **Cosa non mostrare.** Le tracce cominciano quasi sempre da casa, e chiunque può scaricare quello che pubblichi. Il pezzo che decide cosa togliere nel repository non c'è apposta: scrivi il tuo in `private/nascondi.mjs`. Cosa deve fare è spiegato in [`hide.mjs`](tools/hide.mjs).
3. **I posti.** In [`places.mjs`](tools/places.mjs) ci sono le mie zone e le mie cime. Metti le tue.
4. **Via.** `npm run aggiorna` scarica tutto e prepara il sito, `npm start` lo apre su http://localhost:4300.

La prima volta scarica circa 1 GB di rilievo del mondo e ci mette un quarto d'ora. Poi bastano pochi secondi.

Se ne fai uno, mandami il link: mi piacerebbe vederlo.

## Licenza

Il codice, la grafica e i testi sono di Luca Regazzi, con licenza [Creative Commons Attribuzione 4.0](https://creativecommons.org/licenses/by/4.0/deed.it) ([testo completo](LICENSE)). Puoi copiarli, cambiarli e pubblicarli, anche per lavoro, **a patto di citarmi** dove chi guarda lo può vedere, dicendo se hai cambiato qualcosa. Va bene così:

> Basato su [Il mondo che ho visto a piedi](https://github.com/okon3/escursioni) di Luca Regazzi, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.it)

Le mie tracce non fanno parte della licenza: usa le tue. Dati e carattere hanno le loro condizioni, qui sotto.

## Dati e crediti

| Cosa | Da dove viene | Condizioni |
| --- | --- | --- |
| Terreno a colori | [Copernicus DEM GLO-30](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM) | Prodotto con Copernicus WorldDEM-30, © DLR e.V. 2010-2014 e © Airbus Defence and Space GmbH 2014-2018, fornito nell'ambito di COPERNICUS dall'Unione europea e dall'ESA; tutti i diritti riservati |
| Terreno in bianco e nero | [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) di Mapzen | [Le fonti da citare](docs/come-sono-fatti-i-conti.md#il-mondo-e-i-confini) |
| Nomi dei luoghi | © chi contribuisce a [OpenStreetMap](https://www.openstreetmap.org/copyright), tramite [Postpass](https://github.com/woodpeck/postpass) di Geofabrik | [ODbL](https://opendatacommons.org/licenses/odbl/), anche per il file che ne deriva, `nomi.json` |
| Confini in Europa | Eurostat GISCO, © EuroGeographics per i confini amministrativi | Solo per usi non commerciali |
| Regioni e coste italiane | [Istat](https://www.istat.it/notizia/confini-delle-unita-amministrative-a-fini-statistici-al-1-gennaio-2018-2/) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.it) |
| Resto del mondo | Made with [Natural Earth](https://www.naturalearthdata.com) | Pubblico dominio |
| Carattere | [National Park](https://github.com/benhoepner/National-Park) | [SIL Open Font 1.1](site/caratteri/OFL.txt) |

È un progetto personale e non ha legami con Garmin.
