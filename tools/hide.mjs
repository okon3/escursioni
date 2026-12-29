// Cosa non si deve vedere lo decide private/nascondi.mjs, che nel repository non c'è: se pubblichi le tue tracce, scrivi il tuo.
// Una traccia comincia e finisce quasi sempre a casa di qualcuno, e il file con le coordinate lo può scaricare chiunque.
// Deve esportare:
//   prepare(garmin)   dopo ogni scaricamento, se c'è qualcosa da preparare; può non fare niente
//   skip(uscita)      perché un'uscita resta fuori, oppure ''
//   cut(pezzi, id)    i pezzi di traccia da mostrare; ogni pezzo è una lista di punti { lat, lon }
const mine = await import('../private/nascondi.mjs').catch((error) => {
  if (error.code === 'ERR_MODULE_NOT_FOUND') throw new Error('Manca private/nascondi.mjs, che toglie dalle tracce quello che non vuoi mostrare. Cosa deve fare è scritto in tools/hide.mjs.');
  throw error;
});
export const { prepare, skip, cut } = mine;
