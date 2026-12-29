# Come sono fatti i conti

Le scelte dietro alla [mappa](../README.md), con i loro limiti.

## Le uscite

- Chilometri e ore sono quelli di Garmin. Le ore sono quelle che Garmin chiama durata. Nel sito durata e salita sono arrotondate, e delle uscite c'è il mese, non il giorno.
- La salita dal 2022 è quella dell'orologio, che ha il barometro. Prima l'orologio non lo aveva e i suoi numeri non sono affidabili: la ricalcolo dal rilievo, con un metodo tarato sulle uscite che il barometro ce l'hanno. In totale coincide, sulla singola uscita può sbagliare del 10%.
- I passaggi sono giorni diversi in cui sono stato entro 32 metri da un punto. Due registrazioni dello stesso giorno valgono una volta.
- Una cima è raggiunta se la traccia passa a meno di 70 metri. Per i nomi sulla mappa conta anche la quota: sotto a un torrione si passa soltanto.
- Una corsa conta come escursione se ha il GPS, più di 5 km e più di 100 m di salita. Bici e altri sport no: qui si va a piedi.
- Dove manca un pezzo di traccia (GPS spento, funivia) il percorso si interrompe: non viene inventato.

## Il terreno

- Il rilievo a colori è Copernicus DEM GLO-30, un punto ogni 30 metri. Si scarica a riquadri interi di un grado, così la richiesta non rivela i percorsi.
- Pendenze, ombre e laghi li calcola il browser, in un worker ([`rilievo.js`](../site/codice/rilievo.js)). La storia non lo aspetta: comincia sulla mappa in bianco e nero, e i colori arrivano mentre si disegna.
- I sentieri si disegnano in due passaggi: prima, per ogni pixel, il numero di passaggi più alto; poi il colore. Così dove due linee si incrociano non si vede il nodo ([`terreno.js`](../site/codice/terreno.js)).

## Il mondo e i confini

- Il rilievo in bianco e nero viene dai Terrain Tiles, un archivio pubblico su AWS. Si scaricano riquadri fissi: il mondo largo, l'Europa, l'Italia con le Alpi e le zone di [`places.mjs`](../tools/places.mjs). Più ci si allontana da lì, meno ci si può avvicinare senza che la mappa sfochi.
- Le uscite scritte sotto a nazioni e regioni contano dove ho fatto almeno un chilometro sulle tracce pubblicate. Un'uscita sul crinale tra Emilia e Toscana vale per tutte e due.
- Da molto lontano le zone esplorate sarebbero più piccole di un punto: lì il colore è allargato quanto basta a vederle.
- I Terrain Tiles contengono: Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration; United States 3DEP (formerly NED) and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey; Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers; Austria terrain data © offene Daten Österreichs – Digitales Geländemodell (DGM) Österreich; Norway terrain data © Kartverket; e altre fonti nell'[elenco completo](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).

## I nomi

- Cime, paesi, passi, rifugi, laghi e luoghi noti vengono da OpenStreetMap; le città lontane e le cime del mondo da Natural Earth.
- Quali mostrare lo decide [`build-names.mjs`](../tools/build-names.mjs). I luoghi a cui tengo di più stanno in `DEAR`, in `places.mjs`.
- Ogni tipo ha il suo segno: triangolo per le cime, più grande dove sono salito, casetta per i rifugi, `)(` per i passi, goccia per le cascate, rombo per i luoghi noti.

## Comandi

| Comando | Cosa fa |
| --- | --- |
| `npm start` | Apre il sito su questo computer. La porta si cambia con `PORT` |
| `npm run telefono` | Lo apre anche agli altri dispositivi sullo stesso Wi-Fi, senza password |
| `npm run aggiorna` | Scarica le uscite nuove e rifà i dati |
| `npm run dati` | Rifà i dati da quello che è già scaricato |
| `npm test` | Controlla calcoli, tracce e nomi |
| `npm run prova` | Usa il sito in un Chrome vero, con mouse, tastiera e dita simulate, su quattro schermi |
| `npm run fluidita` | Misura i fotogrammi al secondo |
| `npm run pubblica` | Mette `site/` online, sul ramo `gh-pages`, se le prove passano |

## Cartelle

- `site/`: il sito. I dati, in `site/dati/`, non sono nel repository: ognuno mette i suoi.
- `tools/`: scaricamento, preparazione dei dati, server locale e pubblicazione.
- `test/`: prove.
