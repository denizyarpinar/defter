import { yazimBildir, yazimSirasi, type YazimSirasiFn } from './yazimSirasi';

// Task 6.K5b: the one way a JSON file is changed by the contents' edit mode and the trash (was jsonaYaz in
// icindekilerYaz.ts, 6.K5a; the behaviour is the same): modifiedTime → the latest file → the change → modifiedTime
// again; changed meanwhile (another device) → once more from the start, then `cakisma`. No change → nothing written.
// PATCH on the same id.
// D2-1 P1 (KARAR 3): the whole job (every try) runs in the file's write queue (drive/yazimSirasi.ts), so the reading
// state, the contents, the trash, the language … of one file never write over each other in this browser. A second
// try is told as a 'deneme' step.

export interface JsonDrive {
  jsonOku(id: string): Promise<unknown>;
  degisimZamani(id: string): Promise<string>;
  jsonYaz(id: string, obj: unknown): Promise<void>;
}

export interface JsonDegistirSecenek {
  ad?: string;              // the file's name for the write steps ("<book>/kitap.json", "kitaplik.json")
  sira?: YazimSirasiFn;     // the queue (default: yazimSirasi; the tests give one per simulated tab)
}

// true: written
export function jsonDegistir(
  drive: JsonDrive, id: string, degistir: (latest: unknown) => { json: unknown; degisti: boolean }, cakisma: () => Error,
  secenek: JsonDegistirSecenek = {}
): Promise<boolean> {
  const sira = secenek.sira ?? yazimSirasi;
  let tur = 0;
  let cakismaHatasi: Error | undefined;
  return sira(id, async () => {
    for (tur = 1; ; tur++) {
      if (tur > 1) yazimBildir({ dosya: id, ...(secenek.ad ? { ad: secenek.ad } : {}), asama: 'deneme', deneme: tur, zaman: Date.now() });
      const once = await drive.degisimZamani(id);
      const { json, degisti } = degistir(await drive.jsonOku(id));
      if (!degisti) return false;
      if (await drive.degisimZamani(id) !== once) {
        if (tur >= 2) { cakismaHatasi = cakisma(); throw cakismaHatasi; }
        continue;
      }
      await drive.jsonYaz(id, json);
      return true;
    }
  }, {
    ...(secenek.ad ? { ad: secenek.ad } : {}),
    sonuc: yazildi => yazildi ? 'yazildi' : 'degismedi',
    hataSonucu: e => e === cakismaHatasi ? 'cakisma' : undefined,
    deneme: () => tur
  });
}
