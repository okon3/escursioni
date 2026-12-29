// Le cime che contano per i record, con la quota ufficiale e le coordinate di OpenStreetMap. build-data.mjs controlla che la quota
// torni con il rilievo. Tutti gli altri nomi della mappa li sceglie build-names.mjs.
export const PEAKS = [
  ['Monte Cimone', 44.1938, 10.6989, 2165], ['Corno alle Scale', 44.1195, 10.8302, 1945], ['Libro Aperto', 44.1574, 10.7120, 1937],
  ['Monte Giovo', 44.1309, 10.5779, 1991], ['Monte Rondinaio', 44.1153, 10.5930, 1964], ['Alpe Tre Potenze', 44.1160, 10.6316, 1940],
  ['Monte Spigolino', 44.1276, 10.7953, 1827], ['Monte Cervarola', 44.2234, 10.7236, 1623], ['Cima Tauffi', 44.1564, 10.7449, 1799],
  ['Monte Vigese', 44.2039, 11.0941, 1091], ['Monte Sole', 44.3158, 11.2158, 668], ['Monte Adone', 44.3402, 11.2944, 654],
  ['Piz Boè', 46.5089, 11.8283, 3152], ['Fronalpstock', 46.9683, 8.6374, 1921], ['Klingenstock', 46.9574, 8.6746, 1935],
];
/** Luoghi che per me contano più di quanto dica OpenStreetMap: quanto salgono in graduatoria. */
export const DEAR = { 'San Luca': 500, 'Duomo di Firenze': 300, 'Ponte Vecchio': 200, 'Rocchetta Mattei': 200, 'Cascata del Dardagna': 260, 'Lago Scaffaiolo': 220, 'Tre Cime di Lavaredo': 500, 'Lago di Bohinj': 300, 'Lago di Braies': 200, Marmolada: 200 };
// Coordinate del centro o del luogo pubblico: servono solo a dire, nel riepilogo, vicino a cosa sta un sentiero.
export const TOWNS = [
  ['Bologna', 44.4939, 11.3428], ['Firenze', 43.7714, 11.2542], ['Sestola', 44.2306, 10.7714], ['Fanano', 44.2092, 10.7936],
  ['Pievepelago', 44.2061, 10.6167], ['Lizzano in Belvedere', 44.1617, 10.8936], ['Marzabotto', 44.3408, 11.2056],
  ['Passo della Futa', 44.0958, 11.2797], ['Guiglia', 44.4256, 10.9592], ['Montese', 44.2697, 10.9425], ['Zocca', 44.3464, 10.9925],
  ['Loiano', 44.2681, 11.3231], ['Canazei', 46.4772, 11.7711], ['Vigo di Fassa', 46.4194, 11.6750], ['Alleghe', 46.4064, 12.0214],
  ['Riva del Garda', 45.8858, 10.8411], ['Riccione', 43.9994, 12.6564], ['Ferriere', 44.6453, 9.4983], ['Morschach', 46.9822, 8.6186],
  ['Tre Cime di Lavaredo', 46.6187, 12.3028], ['Lago di Bohinj', 46.2840, 13.8570], ['Sasso Marconi', 44.3964, 11.2497], ['Orte', 42.4603, 12.3864],
];
// Le zone del mondo dove ho camminato, da ovest a est quando serve un ordine.
export const REGIONS = [
  { id: 'appennino', name: 'Appennino', where: 'tra Modena, Bologna e Firenze', box: [43.6, 10.3, 44.6, 11.7], cell: 40 },
  { id: 'dolomiti', name: 'Dolomiti', where: 'Fassa, Alleghe, Tre Cime', box: [46.3, 11.4, 46.8, 12.5], cell: 40 },
  { id: 'garda', name: 'Garda', where: 'sopra Riva', box: [45.7, 10.6, 46.0, 11.1], cell: 30 },
  { id: 'svizzera', name: 'Svizzera', where: 'Morschach', box: [46.8, 8.4, 47.2, 8.9], cell: 30 },
  { id: 'slovenia', name: 'Slovenia', where: 'lago di Bohinj', box: [46.1, 13.6, 46.5, 14.1], cell: 30 },
  { id: 'parma', name: 'Valditacca', where: 'Appennino parmense', box: [44.3, 9.9, 44.5, 10.29], cell: 30 },
  { id: 'piacenza', name: 'Val Nure', where: 'Ferriere', box: [44.4, 9.3, 44.8, 9.8], cell: 30 },
  { id: 'riviera', name: 'Riviera', where: 'Riccione', box: [43.9, 12.4, 44.2, 12.9], cell: 30 },
  { id: 'orte', name: 'Orte', where: 'valle del Tevere', box: [42.3, 12.2, 42.6, 12.6], cell: 30 },
];
