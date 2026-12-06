import { viewSize } from '../ui/ekran';
import { OkuyucuTaraf } from './OkuyucuTaraf';
import { OkuyucuServis } from './okuyucuServis';
import { OkuyucuYonetici } from './okuyucuYonetici';

export type { SayfaIsiBaglami } from './OkuyucuTaraf';

const servis = new OkuyucuServis();
const a = new OkuyucuTaraf(document, { ad: 'a', sonek: '', kalemTercihAnahtari: 'defter.kalem', boyut: viewSize, yanYana: () => false }, servis);
const yonetici = new OkuyucuYonetici({ a }, servis);
a.yonetici = yonetici;

export const setKlasorAcma = a.setKlasorAcma;
export const setDosyaCop = a.setDosyaCop;
export const setIcindekilerBaglami = a.setIcindekilerBaglami;
export const bekleyenKalemIdleri = a.bekleyenKalemIdleri;
export const isOkuyucuOpen = a.isOkuyucuOpen;
export const okuyucuKonumu = a.okuyucuKonumu;
export const kalemKaydiCihazaYaz = a.kalemKaydiCihazaYaz;
export const kalemYuklemeSuruyor = a.kalemYuklemeSuruyor;
export const okuyucuAra = a.okuyucuAra;
export const initOkuyucu = a.initOkuyucu;
export const forgetBook = a.forgetBook;
export const openOkuyucu = a.openOkuyucu;
export const openOkuyucuDuzenle = a.openOkuyucuDuzenle;
export const icindekilerDugmesi = a.icindekilerDugmesi;
export const okuyucuOturumKapandi = a.okuyucuOturumKapandi;
export const fotoYuklemeSuruyor = a.fotoYuklemeSuruyor;
export const setSayfaIsi = a.setSayfaIsi;
export const closeOkuyucu = a.closeOkuyucu;
export const sayfaEklemeOrtami = a.sayfaEklemeOrtami;
export const okuyucuYolTasi = a.okuyucuYolTasi;
export const konuSayfaIsiVar = a.konuSayfaIsiVar;
