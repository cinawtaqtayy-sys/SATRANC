import { moveToUci } from './engine';
import { MoveRecord } from './types';

export interface OpeningMatch {
  name: string;
  isGambit: boolean;
  isTrap?: boolean;
  comment: string;
  /** Exact number of plies for this matched book/gambit line */
  plyCount: number;
}

interface OpeningEntry {
  uci: string; // canonical space-separated UCI sequence
  altUci?: string[]; // common move-order transpositions
  name: string;
  isGambit?: boolean;
  isTrap?: boolean;
  comment: string;
}

/**
 * Comprehensive opening, gambit, variation, and trap book in Turkish.
 * Includes move-order transpositions (altUci) so gambits like the Alien Gambit,
 * Stafford, Smith-Morra, Evans, Muzio, Tennison, Halloween, etc. are recognized
 * reliably regardless of subtle move order differences.
 */
const OPENING_BOOK: OpeningEntry[] = [
  // =========================================================================
  // ALIEN GAMBIT (Caro-Kann, French & Scandinavian variants)
  // =========================================================================
  {
    uci: 'e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 g8f6 e4g5',
    altUci: [
      'e2e4 c7c6 d2d4 d7d5 b1d2 d5e4 d2e4 g8f6 e4g5',
      'e2e4 c7c6 b1c3 d7d5 d2d4 d5e4 c3e4 g8f6 e4g5',
      'd2d4 d7d5 e2e4 c7c6 b1c3 d5e4 c3e4 g8f6 e4g5',
    ],
    name: 'Alien Gambiti Hazırlığı',
    isGambit: true,
    isTrap: true,
    comment: 'At g5 karesine çıktı! Rakip ...h6 oynarsa efsanevi Alien Gambiti (Nxf7!) hazır.',
  },
  {
    uci: 'e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 g8f6 e4g5 h7h6',
    altUci: [
      'e2e4 c7c6 d2d4 d7d5 b1d2 d5e4 d2e4 g8f6 e4g5 h7h6',
      'e2e4 c7c6 b1c3 d7d5 d2d4 d5e4 c3e4 g8f6 e4g5 h7h6',
    ],
    name: 'Alien Gambiti (Tetikleme)',
    isGambit: true,
    isTrap: true,
    comment: 'Siyah ...h6 oynayarak tuzağa girdi! Şimdi Nxf7! ile Alien Gambiti başlıyor.',
  },
  {
    uci: 'e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 g8f6 e4g5 h7h6 g5f7',
    altUci: [
      'e2e4 c7c6 d2d4 d7d5 b1d2 d5e4 d2e4 g8f6 e4g5 h7h6 g5f7',
      'e2e4 c7c6 b1c3 d7d5 d2d4 d5e4 c3e4 g8f6 e4g5 h7h6 g5f7',
      'd2d4 d7d5 e2e4 c7c6 b1c3 d5e4 c3e4 g8f6 e4g5 h7h6 g5f7',
    ],
    name: 'Alien Gambiti (Nxf7!)',
    isGambit: true,
    isTrap: true,
    comment: 'Cesur at fedası! Siyah şahın rok hakkını bozup tahtanın ortasına çekiyorsun.',
  },
  {
    uci: 'e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 g8f6 e4g5 h7h6 g5f7 e8f7',
    altUci: [
      'e2e4 c7c6 d2d4 d7d5 b1d2 d5e4 d2e4 g8f6 e4g5 h7h6 g5f7 e8f7',
    ],
    name: 'Alien Gambiti (Kabul Edildi)',
    isGambit: true,
    isTrap: true,
    comment: 'Şah f7 karesinde açıkta kaldı! Beyaz Nf3 ve Ne5+ ile saldırıya hazırlanıyor.',
  },
  {
    uci: 'e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 g8f6 e4g5 h7h6 g5f7 e8f7 g1f3',
    altUci: [
      'e2e4 c7c6 d2d4 d7d5 b1d2 d5e4 d2e4 g8f6 e4g5 h7h6 g5f7 e8f7 g1f3',
    ],
    name: 'Alien Gambiti (Ana Varyant)',
    isGambit: true,
    comment: 'Ana devam yolu! Beyaz e5 karesine at zıplatıp fili d3’e çıkararak şaha baskı kurar.',
  },
  {
    uci: 'e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 g8f6 e4g5 h7h6 g5f7 e8f7 g1f3 c8g4',
    name: 'Alien Gambiti (Bg4 Tuzağı)',
    isGambit: true,
    isTrap: true,
    comment: 'Dikkat! Siyah fili açmaz için çıkardı ama şimdi 8. Ne5+ çatalı var!',
  },
  {
    uci: 'e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 g8f6 e4g5 h7h6 g5f7 e8f7 g1f3 c8g4 f3e5',
    name: 'Alien Gambiti (Ne5+ Çatalı!)',
    isGambit: true,
    isTrap: true,
    comment: 'Müthiş çatal! At hem f7’deki şaha hem g4’teki file saldırarak taşı geri kazanıyor.',
  },
  {
    uci: 'e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 g8f6 e4g5 h7h6 g5f7 e8f7 g1f3 e7e6',
    name: 'Alien Gambiti (e6 Savunması)',
    isGambit: true,
    comment: 'Siyah açık kareleri kapatmaya çalışıyor; Beyaz Bd3 veya Ne5+ ile baskıyı sürdürebilir.',
  },
  {
    uci: 'e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 c8f5 e4g5 h7h6 g5f7',
    altUci: [
      'e2e4 c7c6 d2d4 d7d5 b1d2 d5e4 d2e4 c8f5 e4g5 h7h6 g5f7',
    ],
    name: 'Alien Gambiti (Bf5 Varyantı)',
    isGambit: true,
    isTrap: true,
    comment: 'Filin f5’te olduğu keskin Alien Gambiti varyantı!',
  },
  {
    uci: 'e2e4 d7d5 e4d5 c6d5 d2d4',
    name: 'Caro-Kann / İskandinav Geçişi',
    comment: 'Açık merkezli sağlam bir konum.',
  },
  {
    uci: 'e2e4 d7d5 e4d5 d8d5 b1c3 d5a5 d2d4 c7c6 g1f3 c8f5',
    name: 'İskandinav Savunması (Klasik)',
    comment: 'Vezirin erken çıktığı ama sağlam yapılı İskandinav varyantı.',
  },
  {
    uci: 'e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 c8f5',
    name: 'Caro-Kann (Klasik Varyant)',
    comment: 'Siyah filini piyon zincirinin dışına çıkararak sağlam bir konum kuruyor.',
  },
  {
    uci: 'e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 b8d7',
    name: 'Caro-Kann (Karpov Varyantı)',
    comment: 'Atı f6’ya koymadan önce d7 ile destekleyen sağlam varyant.',
  },
  {
    uci: 'e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 g8f6',
    altUci: ['e2e4 c7c6 d2d4 d7d5 b1d2 d5e4 d2e4 g8f6'],
    name: 'Caro-Kann (Tartakower / Modern)',
    comment: 'Alien Gambitine açılan meşhur Caro-Kann varyantı!',
  },
  {
    uci: 'e2e4 e7e6 d2d4 d7d5 b1c3 d5e4 c3e4 g8f6 e4g5',
    name: 'Alien Gambiti (Fransız / Bonjour)',
    isGambit: true,
    isTrap: true,
    comment: 'Alien Gambitinin Fransız Savunması versiyonu!',
  },
  {
    uci: 'e2e4 e7e6 d2d4 d7d5 b1c3 d5e4 c3e4 g8f6 e4g5 h7h6 g5f7',
    name: 'Alien Gambiti (Fransız Fedası!)',
    isGambit: true,
    isTrap: true,
    comment: 'Fransız savunmasına karşı cesur Alien Gambiti fedası!',
  },
  {
    uci: 'e2e4 d7d5 e4d5 g8f6 d2d4 c8g4',
    name: 'İskandinav (Modern Varyant)',
    comment: 'Siyah hızlı gelişim için piyonu hemen geri almıyor.',
  },
  {
    uci: 'e2e4 d7d5 e4d5 g8f6 c2c4 c7c6',
    name: 'İskandinav / Panov Gambiti',
    isGambit: true,
    comment: 'Açık hatlar için dinamik bir piyon gambiti.',
  },
  {
    uci: 'e2e4 d7d5 e4d5 d8d5 b1c3 d5d8',
    name: 'İskandinav (Geri Çekilme)',
    comment: 'Vezir güvenli ama Beyaz gelişim avantajı kazandı.',
  },

  // =========================================================================
  // KING'S GAMBIT & ALL MAJOR VARIANTS
  // =========================================================================
  {
    uci: 'e2e4 e7e5 f2f4',
    name: 'Şah Gambiti',
    isGambit: true,
    comment: 'Tarihin en romantik gambiti! Merkez ve hızlı saldırı için f-piyonunu feda ettin.',
  },
  {
    uci: 'e2e4 e7e5 f2f4 e5f4',
    name: 'Şah Gambiti (Kabul Edildi)',
    isGambit: true,
    comment: 'Siyah piyonu aldı; Beyaz şimdi güçlü merkez ve f-hattı baskısı kuracak.',
  },
  {
    uci: 'e2e4 e7e5 f2f4 e5f4 g1f3',
    name: 'Şah Gambiti (At Varyantı)',
    isGambit: true,
    comment: 'Vezirin h4’ten şah çekmesini önleyen klasik Şah Gambiti devamı.',
  },
  {
    uci: 'e2e4 e7e5 f2f4 e5f4 g1f3 g7g5',
    name: 'Şah Gambiti (Klasik Savunma)',
    isGambit: true,
    comment: 'Siyah fazladan piyonu g5 ile tutmaya çalışıyor; keskin taktik mücadele!',
  },
  {
    uci: 'e2e4 e7e5 f2f4 e5f4 g1f3 g7g5 h2h4 g5g4 f3e5',
    name: 'Kieseritzky Gambiti',
    isGambit: true,
    comment: 'Beyazın atı merkeze getirip f7 ve g4’e saldırdığı ünlü varyant.',
  },
  {
    uci: 'e2e4 e7e5 f2f4 e5f4 g1f3 g7g5 f1c4 g5g4 e1g1',
    name: 'Muzio Gambiti',
    isGambit: true,
    isTrap: true,
    comment: 'Çılgın Muzio Gambiti! Atı tamamen feda edip f7 karesine öldürücü hücum başlatır.',
  },
  {
    uci: 'e2e4 e7e5 f2f4 e5f4 g1f3 g7g5 f1c4 g5g4 b1c3',
    name: 'McDonnell Gambiti',
    isGambit: true,
    comment: 'Muzio’nun kuzeni! Beyaz f-hattında hızlı şah saldırısı için taş feda ediyor.',
  },
  {
    uci: 'e2e4 e7e5 f2f4 e5f4 f1c4',
    name: 'Fil Gambiti (Şah Gambiti)',
    isGambit: true,
    comment: 'Fil f7’ye nişan alıyor; Siyahın ...Qh4+ hamlesine dikkat!',
  },
  {
    uci: 'e2e4 e7e5 f2f4 d7d5',
    name: 'Falkbeer Karşı Gambiti',
    isGambit: true,
    comment: 'Siyah savunmada kalmak yerine merkezden karşı gambit yapıyor!',
  },
  {
    uci: 'e2e4 e7e5 f2f4 f8c5',
    name: 'Şah Gambiti (Reddedildi · Klasik)',
    isGambit: true,
    comment: 'Gambit reddedildi; siyah fil rok yapmayı engelliyor.',
  },
  {
    uci: 'e2e4 e7e5 f2f4 d7d6',
    name: 'Şah Gambiti (Reddedildi · d6)',
    isGambit: true,
    comment: 'Siyah e5 piyonunu sağlam şekilde destekleyerek gambiti reddetti.',
  },

  // =========================================================================
  // QUEEN'S GAMBIT & VARIANTS
  // =========================================================================
  {
    uci: 'd2d4 d7d5 c2c4',
    altUci: ['c2c4 d7d5 d2d4'],
    name: 'Vezir Gambiti',
    isGambit: true,
    comment: 'Satrancın en prestijli gambiti! Merkezi kontrol etmek için c-piyonunu öneriyor.',
  },
  {
    uci: 'd2d4 d7d5 c2c4 d5c4',
    name: 'Vezir Gambiti (Kabul Edildi)',
    isGambit: true,
    comment: 'Piyon alındı ancak Beyaz merkezi kolayca ele geçirip piyonu geri alabilir.',
  },
  {
    uci: 'd2d4 d7d5 c2c4 e7e6',
    name: 'Vezir Gambiti (Kabul Edilmedi)',
    isGambit: true,
    comment: 'Siyah merkezdeki d5 piyonunu sağlam tutarak klasik savunma kurdu.',
  },
  {
    uci: 'd2d4 d7d5 c2c4 c7c6',
    name: 'Slav Savunması (Vezir Gambiti)',
    isGambit: true,
    comment: 'c8 filinin önünü kapatmadan d5 piyonunu koruyan sağlam savunma.',
  },
  {
    uci: 'd2d4 d7d5 c2c4 c7c6 g1f3 g8f6 b1c3 e7e6',
    name: 'Yarı-Slav Savunması',
    isGambit: true,
    comment: 'Slav ve Vezir Gambitinin keskin birleşimi.',
  },
  {
    uci: 'd2d4 d7d5 c2c4 e7e6 b1c3 c7c5',
    name: 'Tarrasch Savunması',
    isGambit: true,
    comment: 'Siyahın aktif taş oyunu için izole piyonu göze aldığı dinamik varyant.',
  },
  {
    uci: 'd2d4 d7d5 c2c4 e7e5',
    name: 'Albin Karşı Gambiti',
    isGambit: true,
    isTrap: true,
    comment: 'Vezir Gambitine karşı merkezden cesur karşı gambit! (Lasker tuzağı içerir)',
  },
  {
    uci: 'd2d4 d7d5 c2c4 e7e5 d4e5 d5d4',
    name: 'Albin Karşı Gambiti (d4 Baskısı)',
    isGambit: true,
    comment: 'Siyah d4 piyonuyla Beyazın rahat gelişmesini engelliyor.',
  },
  {
    uci: 'd2d4 d7d5 c2c4 e7e6 b1c3 g8f6 c1g5',
    name: 'Vezir Gambiti (Klasik Bg5)',
    isGambit: true,
    comment: 'Atı açmaza alarak d5 piyonuna baskı kuran klasik ana yol.',
  },

  // =========================================================================
  // FAMOUS TACTICAL & TRICK GAMBITS
  // =========================================================================
  {
    uci: 'e2e4 e7e5 g1f3 b8c6 b1c3 g8f6 f3e5',
    altUci: ['e2e4 e7e5 b1c3 g8f6 g1f3 b8c6 f3e5'],
    name: 'Cadılar Bayramı Gambiti (Halloween)',
    isGambit: true,
    isTrap: true,
    comment: 'Atı e5’te feda edip güçlü piyon merkeziyle rakip atları kovalayan sürpriz gambit!',
  },
  {
    uci: 'e2e4 e7e5 g1f3 g8f6 f3e5 b8c6',
    name: 'Stafford Gambiti',
    isGambit: true,
    isTrap: true,
    comment: 'Tuzaklarla dolu Stafford Gambiti! Beyaz dikkatsiz oynarsa hızlı mat olabilir.',
  },
  {
    uci: 'e2e4 e7e5 g1f3 g8f6 f3e5 b8c6 e5c6 d7c6',
    name: 'Stafford Gambiti (Kabul Edildi)',
    isGambit: true,
    isTrap: true,
    comment: 'Siyahın iki fil hattı da açıldı; ...Bc5 ve ...Ng4 çok tehlikeli olabilir!',
  },
  {
    uci: 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 b2b4',
    altUci: ['e2e4 e7e5 f1c4 f8c5 g1f3 b8c6 b2b4'],
    name: 'Evans Gambiti',
    isGambit: true,
    comment: 'Efsanevi Evans Gambiti! Tempo ve güçlü merkez için b-piyonunu feda eder.',
  },
  {
    uci: 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 b2b4 c5b4 c2c3',
    name: 'Evans Gambiti (Kabul Edildi)',
    isGambit: true,
    comment: 'Beyaz tempo ile merkezi kurup c3–d4 dalgasıyla saldıracak!',
  },
  {
    uci: 'e2e4 e7e5 d2d4 e5d4 c2c3',
    name: 'Danimarka Gambiti',
    isGambit: true,
    comment: 'Çok saldırgan bir gambit! İki fili de rakip şaha doğrultmak için piyon feda eder.',
  },
  {
    uci: 'e2e4 e7e5 d2d4 e5d4 c2c3 d4c3 f1c4 c3b2 c1b2',
    name: 'Danimarka Gambiti (Çift Feda)',
    isGambit: true,
    comment: 'İki piyon feda edildi ama Beyazın iki fili de müthiş çaprazlarda!',
  },
  {
    uci: 'e2e4 e7e5 g1f3 b8c6 d2d4 e5d4 f1c4',
    altUci: ['e2e4 e7e5 d2d4 e5d4 g1f3 b8c6 f1c4'],
    name: 'İskoç Gambiti',
    isGambit: true,
    comment: 'Hızlı gelişim ve f7 karesine baskı kuran klasik gambit.',
  },
  {
    uci: 'e2e4 e7e5 g1f3 b8c6 d2d4 e5d4 c2c3',
    name: 'Göring Gambiti',
    isGambit: true,
    comment: 'İskoç açılışının Danimarka tarzı keskin gambiti!',
  },
  {
    uci: 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 d2d4 e5d4 e1g1',
    name: 'Max Lange Saldırısı',
    isGambit: true,
    comment: 'Karmaşık taktiklerle dolu keskin bir saldırı gambiti.',
  },
  {
    uci: 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 d2d4 e5d4 e1g1',
    name: 'Nakhmanson / İtalyan Gambiti',
    isGambit: true,
    comment: 'Merkezde rokla birleşen çok keskin bir taktik gambit.',
  },
  {
    uci: 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 b1c3 f6e4 c3e4 d7d5',
    name: 'İki At Çatal Numarası',
    isGambit: true,
    comment: 'Siyah merkezi ...d5 çatalıyla geri alıp rahat bir konum kuruyor.',
  },
  {
    uci: 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 b1c3 f6e4 e1g1',
    name: 'Nakhmanson Gambiti',
    isGambit: true,
    isTrap: true,
    comment: 'e-hattını açıp f7’ye saldıran çok tehlikeli bir gambit!',
  },
  {
    uci: 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 f3g5',
    name: 'Kızarmış Ciğer Saldırısı (Fried Liver)',
    isGambit: true,
    isTrap: true,
    comment: 'f7 karesine doğrudan iki taşla saldıran efsanevi hücum!',
  },
  {
    uci: 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 f3g5 f8c5',
    name: 'Traxler Karşı Gambiti',
    isGambit: true,
    isTrap: true,
    comment: 'İnanılmaz taktik! Siyah f7’yi bırakıp f2’ye karşı saldırı başlatıyor!',
  },
  {
    uci: 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 f3g5 d7d5 e4d5 f6d5 g5f7',
    name: 'Kızarmış Ciğer Fedası (Nxf7!)',
    isGambit: true,
    isTrap: true,
    comment: 'Gerçek Fried Liver fedası! Şahı tahtanın ortasına çıkarıp Qf3+ ile vuruyor.',
  },
  {
    uci: 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c4f7',
    name: 'Jerome Gambiti',
    isGambit: true,
    isTrap: true,
    comment: 'Çılgın Jerome Gambiti! Fil f7 karesinde şahın rok hakkını bozmak için feda edilir.',
  },
  {
    uci: 'e2e4 d7d5 g1f3',
    altUci: ['g1f3 d7d5 e2e4'],
    name: 'Tennison (ICBM) Gambiti',
    isGambit: true,
    isTrap: true,
    comment: 'Ünlü tuzak gambiti! Rakip dikkatsiz oynarsa vezirini kaybedebilir.',
  },
  {
    uci: 'e2e4 e7e5 f1c4 g8f6 d2d4',
    name: 'Urusov Gambiti',
    isGambit: true,
    comment: 'Hızlı gelişim ve e-hattı baskısı sağlayan az bilinen ama tehlikeli gambit.',
  },
  {
    uci: 'e2e4 e7e5 g1f3 b8c6 b1c3 g8f6 d2d4 e5d4 c3d5',
    name: 'Belgrad Gambiti',
    isGambit: true,
    comment: 'Dört at açılışındaki keskin piyon gambiti.',
  },
  {
    uci: 'e2e4 e7e5 g1f3 d7d6 d2d4',
    name: 'Philidor Merkezi',
    comment: 'Sağlam Philidor savunmasına karşı merkezi hemen açan devam.',
  },
  {
    uci: 'e2e4 e7e5 g1f3 f7f5',
    name: 'Letonya Gambiti',
    isGambit: true,
    comment: 'Siyahın aşırı saldırgan ve riskli karşı gambiti.',
  },
  {
    uci: 'e2e4 e7e5 g1f3 d7d5',
    name: 'Fil Gambiti / Fil (Elephant) Gambiti',
    isGambit: true,
    comment: 'Siyahın merkezden hemen piyon feda ettiği keskin sürpriz gambit.',
  },
  {
    uci: 'e2e4 e7e5 g1f3 b8c6 f1c4 f7f5',
    name: 'Rousseau Gambiti',
    isGambit: true,
    comment: 'İtalyan Açılışına karşı sürpriz karşı gambit!',
  },
  {
    uci: 'e2e4 e7e5 b1c3 g8f6 f2f4',
    name: 'Viyana Gambiti',
    isGambit: true,
    comment: 'Şah Gambitinin daha güvenli ve at destekli keskin versiyonu!',
  },
  {
    uci: 'e2e4 e7e5 b1c3 g8f6 f2f4 d7d5',
    name: 'Viyana Gambiti (d5 Karşı Hamlesi)',
    isGambit: true,
    comment: 'Siyahın Viyana Gambitine verdiği en doğru merkez cevabı.',
  },
  {
    uci: 'e2e4 e7e5 b1c3 b8c6 f2f4',
    name: 'Viyana Gambiti (Nc6)',
    isGambit: true,
    comment: 'Beyaz kanattan f4 sürerek saldırgan bir oyun açıyor.',
  },
  {
    uci: 'e2e4 e7e5 f1c4 f8c5 b2b4',
    name: 'Kanat Gambiti (Fil Açılışı)',
    isGambit: true,
    comment: 'Tempo ve merkez kontrolü için kanat piyonunu feda eder.',
  },
  {
    uci: 'e2e4 e7e5 d2d4 e5d4',
    name: 'Merkez Gambiti',
    isGambit: true,
    comment: 'Erken merkez açılışı; hızlı gelişim için piyon bırakılır.',
  },
  {
    uci: 'e2e4 e7e5 g1f3 g8f6 f3e5 d7d6 e5f7',
    name: 'Cochrane Gambiti',
    isGambit: true,
    comment: 'Petrov savunmasına karşı şahı f7’de yakalayan at fedası!',
  },
  {
    uci: 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 b1c3 g8f6 d2d3 d7d6 c1g5',
    name: 'İtalyan / Giuoco Piano',
    comment: 'Klasik ve dengeli İtalyan orta oyunu.',
  },
  {
    uci: 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 f8e7 f1e1 b7b5 a4b3 e8g8 c2c3 d7d5',
    name: 'Marshall Gambiti (İspanyol)',
    isGambit: true,
    comment: 'Ustaların favorisi! Siyah piyon feda edip şah kanadında fırtına estirir.',
  },

  // =========================================================================
  // SICILIAN, FRENCH, CARO-KANN, D4 GAMBITS
  // =========================================================================
  {
    uci: 'e2e4 c7c5 d2d4 c5d4 c2c3',
    altUci: ['e2e4 c7c5 c2c3 d2d4'],
    name: 'Smith-Morra Gambiti',
    isGambit: true,
    comment: 'Sicilya’ya karşı açık hatlar ve yıldırım gelişim veren popüler gambit!',
  },
  {
    uci: 'e2e4 c7c5 b2b4',
    name: 'Sicilya Kanat Gambiti',
    isGambit: true,
    comment: 'b-piyonunu feda ederek güçlü merkez kurmaya çalışan saldırgan gambit.',
  },
  {
    uci: 'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6',
    name: 'Sicilya Najdorf Varyantı',
    comment: 'Dünya şampiyonlarının en çok oynadığı keskin Sicilya varyantı.',
  },
  {
    uci: 'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 g7g6',
    name: 'Sicilya Ejderha Varyantı',
    comment: 'Siyah filin uzun çaprazdan ateş ettiği çok keskin varyant.',
  },
  {
    uci: 'e2e4 e7e6 d2d4 d7d5 e4e5 c7c5 c2c3 b8c6 g1f3 d8b6 f1d3',
    name: 'Milner-Barry Gambiti (Fransız)',
    isGambit: true,
    comment: 'Beyaz d4 piyonunu feda edip hızlı şah kanadı saldırısı başlatıyor!',
  },
  {
    uci: 'd2d4 e7e5',
    name: 'Englund Gambiti',
    isGambit: true,
    isTrap: true,
    comment: 'd4’e karşı sürpriz ve tuzaklı gambit! Beyaz dikkatli olmalı.',
  },
  {
    uci: 'd2d4 e7e5 d4e5 b8c6 g1f3 d8e7',
    name: 'Englund Gambiti (Tuzak Hattı)',
    isGambit: true,
    isTrap: true,
    comment: 'Vezir e5’i hedef alıyor; Beyaz b2 karesindeki tuzağa dikkat etmeli!',
  },
  {
    uci: 'd2d4 g8f6 c2c4 e7e5',
    name: 'Budapeşte Gambiti',
    isGambit: true,
    comment: 'Siyahın aktif taş oyunu için piyon feda ettiği keskin d4 gambiti.',
  },
  {
    uci: 'd2d4 g8f6 c2c4 c7c5 d4d5 b7b5',
    name: 'Benko Gambiti',
    isGambit: true,
    comment: 'Vezir kanadındaki iki hattı açıp uzun süreli baskı kuran konumsal gambit.',
  },
  {
    uci: 'd2d4 g8f6 c2c4 e7e6 g1f3 c7c5 d4d5 b7b5',
    name: 'Blumenfeld Gambiti',
    isGambit: true,
    comment: 'Güçlü piyon merkezi ve hızlı saldırı için kanat piyonunu feda eder.',
  },
  {
    uci: 'd2d4 d7d5 e2e4 d5e4 b1c3',
    name: 'Blackmar-Diemer Gambiti',
    isGambit: true,
    comment: 'Hızlı şah saldırısı için merkez piyonunu feda eden cesur gambit.',
  },
  {
    uci: 'f2f4 e7e5',
    name: 'From Gambiti',
    isGambit: true,
    isTrap: true,
    comment: 'Bird açılışına karşı çok keskin karşı gambit!',
  },
  {
    uci: 'd2d4 g8f6 c1f4',
    altUci: ['d2d4 d7d5 c1f4'],
    name: 'Londra Sistemi',
    comment: 'Sağlam, kolay öğrenilen ve çok popüler bir açılış sistemi.',
  },
  {
    uci: 'd2d4 g8f6 c2c4 g7g6',
    name: 'Şah-Hint Savunması',
    comment: 'Siyahın merkezi uzaktan hedef aldığı dinamik savunma.',
  },
  {
    uci: 'e2e4 d7d5 e4d5 g8f6 c2c4 e7e6',
    name: 'İskandinav / İzlanda Gambiti',
    isGambit: true,
    comment: 'Siyah hızlı gelişim ve e-hattı baskısı için piyon feda ediyor.',
  },

  // =========================================================================
  // TRAPS & FAMOUS CHECKMATES
  // =========================================================================
  {
    uci: 'e2e4 e7e5 d1h5',
    name: 'Çoban Matı Girişimi',
    isTrap: true,
    comment: 'Erken vezir hamlesi! f7 karesini hedefliyor ama rakip ...Nc6 ve ...g6 ile tempo kazanabilir.',
  },
  {
    uci: 'e2e4 e7e5 f1c4 b8c6 d1h5',
    altUci: ['e2e4 e7e5 d1h5 b8c6 f1c4'],
    name: 'Çoban Matı Tehdidi!',
    isTrap: true,
    comment: 'f7 karesine mat tehdidi! Siyah mutlaka ...g6 veya ...Qe7 oynamalı.',
  },
  {
    uci: 'e2e4 e7e5 g1f3 d7d6 f1c4 c8g4 b1c3 g7g6 f3e5',
    name: 'Légal Matı / Tuzağı!',
    isGambit: true,
    isTrap: true,
    comment: 'Ünlü vezir fedası tuzağı! ...Bxd1 oynarsa Bxf7+ ve Nd5# mat olur!',
  },

  // =========================================================================
  // CLASSIC OPENINGS (Book Moves)
  // =========================================================================
  {
    uci: 'e2e4 e7e5 g1f3 b8c6 f1c4',
    name: 'İtalyan Açılışı',
    comment: 'Klasik ve sağlam açılış teorisi; f7 karesi ve merkez hedefleniyor.',
  },
  {
    uci: 'e2e4 e7e5 g1f3 b8c6 f1b5',
    name: 'İspanyol Açılışı (Ruy Lopez)',
    comment: 'Satranç tarihinin en köklü ve güçlü açılışlarından biri.',
  },
  {
    uci: 'e2e4 e7e5 g1f3 b8c6 d2d4',
    name: 'İskoç Açılışı',
    comment: 'Merkezi erken açan aktif ve net bir açılış teorisi.',
  },
  {
    uci: 'e2e4 e7e5 g1f3 g8f6',
    name: 'Petrov Savunması',
    comment: 'Siyahın e4 piyonuna hemen karşı saldırdığı dengeli savunma.',
  },
  {
    uci: 'e2e4 c7c5',
    name: 'Sicilya Savunması',
    comment: 'Dengeleri bozan ve kazanmak için oynanan en popüler savunma.',
  },
  {
    uci: 'e2e4 e7e6',
    name: 'Fransız Savunması',
    comment: 'Sağlam piyon zinciri ve karşı saldırıya dayalı klasik savunma.',
  },
  {
    uci: 'e2e4 c7c6',
    name: 'Caro-Kann Savunması',
    comment: 'Sağlam yapılı savunma; Alien Gambitine karşı dikkatli olmalı!',
  },
  {
    uci: 'e2e4 d7d5',
    name: 'İskandinav Savunması',
    comment: 'Merkeze ilk hamlede meydan okuyan doğrudan savunma.',
  },
  {
    uci: 'e2e4 e7e5',
    name: 'Açık Oyun (Şah Piyonu)',
    comment: 'Merkezde karşılıklı alan kontrolü; birçok gambite kapı açar.',
  },
  {
    uci: 'd2d4 d7d5',
    name: 'Kapalı Oyun (Vezir Piyonu)',
    comment: 'Sağlam merkez mücadelesi; Vezir Gambitine açılır.',
  },
  {
    uci: 'c2c4',
    name: 'İngiliz Açılışı',
    comment: 'd5 karesini kontrol ederek başlayan esnek bir açılış.',
  },
  {
    uci: 'g1f3',
    name: 'Réti Açılışı',
    comment: 'Merkezi uzaktan kontrol eden modern ve esnek başlangıç.',
  },
  {
    uci: 'e2e4 d7d6',
    name: 'Pirc Savunması',
    comment: 'Siyahın merkezi uzaktan hedef aldığı hipermodern savunma.',
  },
  {
    uci: 'e2e4 g8f6',
    name: 'Alekhine Savunması',
    comment: 'Beyaz piyonları ileri çekip sonra saldırmayı hedefleyen savunma.',
  },
  // --- Comprehensive d4 / Indian / flank openings (move 1-4) ---
  {
    uci: 'd2d4 g8f6',
    name: 'Hint Savunması (Indian Game)',
    comment: 'Esnek başlangıç! Budapeşte Gambiti, Benko, Şah-Hint veya Nimzo-Hint’e açılır.',
  },
  {
    uci: 'd2d4 g8f6 c2c4 e7e5 d4e5 f6e4',
    name: 'Fajarowicz Gambiti',
    isGambit: true,
    isTrap: true,
    comment: 'Budapeşte Gambitinin aşırı keskin ve tuzaklı varyantı!',
  },
  {
    uci: 'd2d4 g8f6 c1g5',
    name: 'Trompowsky Saldırısı',
    comment: 'Atı hemen baskıya alan doğrudan ve sürpriz bir d4 açılışı.',
  },
  {
    uci: 'd2d4 g8f6 g1f3 d7d5 c1g5',
    name: 'Torre Saldırısı',
    comment: 'Sağlam yapılı ve şah kanadı saldırısı hazırlayan sistem.',
  },
  {
    uci: 'd2d4 d7d5 g1f3 g8f6 e2e3',
    name: 'Colle Sistemi',
    comment: 'e4 sürüşü hazırlayan sade ama etkili bir saldırı düzeni.',
  },
  {
    uci: 'd2d4 g8f6 c2c4 e7e6 b1c3 f8b4',
    name: 'Nimzo-Hint Savunması',
    comment: 'b4 filiyle atı açmaza alan en klasik ve güçlü Hint savunması.',
  },
  {
    uci: 'd2d4 g8f6 c2c4 e7e6 g1f3 b7b6',
    name: 'Vezir-Hint Savunması',
    comment: 'b7 filiyle e4 karesini uzaktan kontrol eden sağlam savunma.',
  },
  {
    uci: 'd2d4 g8f6 c2c4 g7g6 b1c3 d7d5',
    name: 'Grünfeld Savunması',
    comment: 'Beyazın merkezini kurmasına izin verip sonradan yıkmayı hedefleyen keskin savunma.',
  },
  {
    uci: 'd2d4 c7c5',
    name: 'Benoni Savunması',
    comment: 'Asimetrik ve dinamik bir d4 karşı oyunu.',
  },
  {
    uci: 'd2d4 f7f5',
    name: 'Hollanda Savunması',
    comment: 'e4 karesini kontrol edip şah kanadından saldıran iddialı savunma.',
  },
  {
    uci: 'd2d4',
    name: 'Vezir Piyonu Açılışı',
    comment: 'Sağlam ve konumsal merkez kontrolü; Vezir Gambiti veya Londra’ya açılır.',
  },
  {
    uci: 'e2e4',
    name: 'Şah Piyonu Açılışı',
    comment: 'Hızlı gelişim ve açık hatlar! Birçok ünlü gambite kapı açar.',
  },
  {
    uci: 'f2f4',
    name: 'Bird Açılışı',
    comment: 'Kanattan e5 karesini tutan iddialı bir açılış.',
  },
  {
    uci: 'b2b3',
    name: 'Larsen Açılışı',
    comment: 'Filin b2’den uzun çapraza çıktığı modern açılış.',
  },
  {
    uci: 'b2b4',
    name: 'Sokolsky (Orangutan) Açılışı',
    comment: 'Kanat piyonuyla sürpriz yaratan eğlenceli bir başlangıç.',
  },
  {
    uci: 'e2e4 g7g6',
    name: 'Modern Savunma',
    comment: 'Merkezi uzaktan hedef alan esnek bir kurulum.',
  },
  {
    uci: 'e2e4 b7b6',
    name: 'Owen Savunması',
    comment: 'Filin b7’den e4 piyonuna bastığı hipermodern savunma.',
  },
];

/**
 * Matches the current UCI history against exact openings, transpositions (altUci),
 * and smart tactical gambit patterns (e.g., Nxf7 Alien-style sacrifice against Caro-Kann/French/Scandinavian).
 */
export function matchOpening(history: MoveRecord[]): {
  exact: OpeningMatch | null;
  active: OpeningMatch | null;
} {
  if (history.length === 0 || history.length > 22) {
    return { exact: null, active: null };
  }

  const uciList = history.map((m) => moveToUci(m));
  const uciStr = uciList.join(' ');
  let exact: OpeningMatch | null = null;
  let active: OpeningMatch | null = null;

  for (const entry of OPENING_BOOK) {
    const candidates = [entry.uci, ...(entry.altUci ?? [])];
    for (const seq of candidates) {
      const entryLen = seq.split(' ').length;
      if (uciStr === seq) {
        if (!exact || entryLen >= exact.plyCount) {
          exact = {
            name: entry.name,
            isGambit: Boolean(entry.isGambit),
            isTrap: Boolean(entry.isTrap),
            comment: entry.comment,
            plyCount: entryLen,
          };
        }
      }
      if (uciStr === seq || uciStr.startsWith(`${seq} `)) {
        if (!active || entryLen > active.plyCount) {
          active = {
            name: entry.name,
            isGambit: Boolean(entry.isGambit),
            isTrap: Boolean(entry.isTrap),
            comment: entry.comment,
            plyCount: entryLen,
          };
        }
      }
    }
  }

  // Fallback transposition pattern detector for Alien Gambit (Ng5 -> ...h6 -> Nxf7)
  if (!exact && history.length >= 6 && history.length <= 14) {
    const last = history[history.length - 1];
    const lastUci = uciList[uciList.length - 1];
    const firstBlackMove = uciList[1];
    const isCaroOrFrenchOrScand =
      firstBlackMove === 'c7c6' ||
      firstBlackMove === 'e7e6' ||
      firstBlackMove === 'd7d5';
    const whiteWentNg5 = uciList.some((u, i) => i % 2 === 0 && u.endsWith('g5'));
    if (
      isCaroOrFrenchOrScand &&
      whiteWentNg5 &&
      last.piece.color === 'w' &&
      last.piece.type === 'n' &&
      lastUci.endsWith('f7')
    ) {
      exact = {
        name: 'Alien Gambiti (Nxf7!)',
        isGambit: true,
        isTrap: true,
        comment:
          'At feda edildi! Siyah şahın rok hakkını bozup açık alana çekiyorsun.',
        plyCount: history.length,
      };
      active = exact;
    } else if (
      isCaroOrFrenchOrScand &&
      !active &&
      last.piece.color === 'w' &&
      last.piece.type === 'n' &&
      lastUci.endsWith('g5') &&
      uciList.slice(0, -1).some((u) => u.endsWith('e4'))
    ) {
      active = {
        name: 'Alien Gambiti Hazırlığı',
        isGambit: true,
        isTrap: true,
        comment: 'Rakip ...h6 oynarsa f7 üzerinde Alien Gambiti (Nxf7!) yapılabilir.',
        plyCount: history.length,
      };
    }
  }

  return { exact, active };
}
