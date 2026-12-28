import { analyzeTopMoves, evaluatePosition, findBestMove, hasForcedMate } from './ai';
import {
  getLegalMoves,
  isSquareAttacked,
  makeMove,
  oppositeColor,
  squareToAlgebraic,
  squaresEqual,
} from './engine';
import { matchOpening } from './openings';
import {
  Color,
  GameState,
  Move,
  MoveAnalysis,
  MoveClassification,
  MoveRecord,
  PieceType,
} from './types';

export interface ClassificationMeta {
  label: string;
  shortLabel: string;
  symbol: string;
  bg: string;
  fg: string;
  textColor: string;
  isPositive: boolean;
  isError: boolean;
}

export const CLASSIFICATION_META: Record<
  MoveClassification,
  ClassificationMeta
> = {
  brilliant: {
    label: 'Dâhiyane!',
    shortLabel: 'Dâhiyane',
    symbol: '!!',
    bg: '#1BACA6',
    fg: '#FFFFFF',
    textColor: '#3EDAD3',
    isPositive: true,
    isError: false,
  },
  great: {
    label: 'Harika Hamle!',
    shortLabel: 'Harika',
    symbol: '!',
    bg: '#5C8BB0',
    fg: '#FFFFFF',
    textColor: '#84B8E0',
    isPositive: true,
    isError: false,
  },
  gambit: {
    label: 'Gambit!',
    shortLabel: 'Gambit',
    symbol: '⚔',
    bg: '#8E6BC9',
    fg: '#FFFFFF',
    textColor: '#BFA3F2',
    isPositive: true,
    isError: false,
  },
  book: {
    label: 'Teori Hamlesi',
    shortLabel: 'Teori',
    symbol: '📖',
    bg: '#9C7E5C',
    fg: '#FFFFFF',
    textColor: '#D4B590',
    isPositive: true,
    isError: false,
  },
  best: {
    label: 'En İyi Hamle',
    shortLabel: 'En İyi',
    symbol: '★',
    bg: '#81B64C',
    fg: '#FFFFFF',
    textColor: '#9CD167',
    isPositive: true,
    isError: false,
  },
  excellent: {
    label: 'Mükemmel',
    shortLabel: 'Mükemmel',
    symbol: '✓',
    bg: '#96BC4B',
    fg: '#FFFFFF',
    textColor: '#B3D66F',
    isPositive: true,
    isError: false,
  },
  good: {
    label: 'İyi Hamle',
    shortLabel: 'İyi',
    symbol: '●',
    bg: '#7F9368',
    fg: '#FFFFFF',
    textColor: '#BAC9A7',
    isPositive: true,
    isError: false,
  },
  forced: {
    label: 'Zorunlu Hamle',
    shortLabel: 'Zorunlu',
    symbol: '→',
    bg: '#7E7466',
    fg: '#FFFFFF',
    textColor: '#BDB3A3',
    isPositive: false,
    isError: false,
  },
  inaccuracy: {
    label: 'Şüpheli Hamle',
    shortLabel: 'Şüpheli',
    symbol: '?!',
    bg: '#F0C132',
    fg: '#1A1612',
    textColor: '#F7D15A',
    isPositive: false,
    isError: true,
  },
  mistake: {
    label: 'Hata',
    shortLabel: 'Hata',
    symbol: '?',
    bg: '#E58F2A',
    fg: '#FFFFFF',
    textColor: '#F5AD56',
    isPositive: false,
    isError: true,
  },
  blunder: {
    label: 'Büyük Hata',
    shortLabel: 'Büyük Hata',
    symbol: '??',
    bg: '#CA3431',
    fg: '#FFFFFF',
    textColor: '#F28684',
    isPositive: false,
    isError: true,
  },
};

const PIECE_VALUE: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 100,
};

const PIECE_TR: Record<PieceType, string> = {
  p: 'piyonun',
  n: 'atın',
  b: 'filin',
  r: 'kalen',
  q: 'vezirin',
  k: 'şahın',
};

// Track last picked index per phrase bucket so the coach never repeats the same sentence twice in a row
const lastPickedByBucket = new Map<string, number>();

function pickVaried(bucket: string, options: string[]): string {
  if (options.length === 1) return options[0];
  const prev = lastPickedByBucket.get(bucket) ?? -1;
  let idx = Math.floor(Math.random() * options.length);
  if (idx === prev) {
    idx = (idx + 1 + Math.floor(Math.random() * (options.length - 1))) % options.length;
  }
  lastPickedByBucket.set(bucket, idx);
  return options[idx];
}

function getSanHelper(state: GameState, move: Move): string {
  const next = makeMove(state, move);
  return next.history[next.history.length - 1]?.san ?? '';
}

function computeMaterialDiff(state: GameState, color: Color): number {
  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = state.board[r][c];
      if (!p || p.type === 'k') continue;
      score += p.color === color ? PIECE_VALUE[p.type] : -PIECE_VALUE[p.type];
    }
  }
  return score;
}

function isCenterSquare(row: number, col: number): boolean {
  return row >= 2 && row <= 5 && col >= 2 && col <= 5;
}

function countNonPawnPieces(state: GameState): number {
  let count = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = state.board[r][c];
      if (p && p.type !== 'p' && p.type !== 'k') count++;
    }
  }
  return count;
}

/**
 * Generates rich, context-aware, non-repeating Turkish coach commentary.
 */
function buildContextualComment(params: {
  classification: MoveClassification;
  move: Move;
  afterState: GameState;
  bestSan: string;
  playedScore: number;
  bestScore: number;
  ply: number;
  mateTrap?: boolean;
}): string {
  const {
    classification,
    move,
    afterState,
    bestSan,
    playedScore,
    bestScore,
    ply,
    mateTrap,
  } = params;
  const pieceWord = PIECE_TR[move.piece.type];
  const dest = squareToAlgebraic(move.to);
  const isEndgame = countNonPawnPieces(afterState) <= 6;
  const isOpening = ply <= 10;
  const inCenter = isCenterSquare(move.to.row, move.to.col);

  switch (classification) {
    case 'brilliant':
      if (mateTrap) {
        return pickVaried('brilliant_mate', [
          `İnanılmaz bir feda! ${pieceWord.charAt(0).toUpperCase() + pieceWord.slice(1)} ${dest} karesinde alınırsa zorunlu mat ağı kapanıyor!`,
          `Dâhiyane tuzak! Rakip bu ${pieceWord.slice(0, -1)} fedasını kabul ederse kurtuluş yok, mat geliyor!`,
          `Büyük usta dokunuşu! ${dest} karesine yapılan bu cesur feda doğrudan zorunlu mata gidiyor!`,
          `Göz kamaştıran bir taktik! Taşını bilerek bıraktın ve rakibi mata sıkıştırdın.`,
        ]);
      }
      return pickVaried('brilliant_tactic', [
        `Olağanüstü hesap! ${dest} karesindeki bu gerçek fedayla oyunun kaderini tamamen lehine çevirdin!`,
        `Nefes kesen bir taktik feda! Rakip taşını alsa bile büyük bir karşı darbeyle ezici üstünlük kuruyorsun.`,
        `Cesaret ve hesap bir arada! Bu fedayla konumu tamamen paramparça ettin.`,
        `Alkışlık bir fedakârlık! Taşını verip karşılığında çok daha büyük bir üstünlük koparıyorsun.`,
      ]);

    case 'great':
      if (playedScore >= 49000) {
        return pickVaried('great_mate', [
          `Şahane görüş! Zorunlu mata götüren tek doğru yolu yakaladın.`,
          `Çok keskin bir bitiriş! Rakibin savunmasını tamamen çözen tek hamle buydu.`,
          `Matı kokladın! Bu konumda oyunu bitiren eşsiz hamleyi buldun.`,
        ]);
      }
      return pickVaried('great', [
        `Kritik anda tek güçlü hamleyi buldun! Baskıyı anında lehine çevirdin.`,
        `Soğukkanlı ve keskin! Diğer tüm seçenekler zayıf kalırken tam isabet yaptın.`,
        `Harika bir taktik sezgi! Bu hamleyle rakibin planını boşa çıkardın.`,
        `Tam zamanında gelen kritik bir hamle; dengeleri bir anda senin tarafına yıktı.`,
        `Zor bir konumda parlayan tek çözüm buydu, tebrikler!`,
      ]);

    case 'best':
      if (move.isCastle) {
        return pickVaried('best_castle', [
          `Şahı güvene alıp kaleyi devreye sokan kitap gibi bir rok!`,
          `Çok doğru bir zamanlama; rok atarak şah güvenliğini sağladın.`,
          `En iyi tercih! Hem şahın korundu hem kale aktif hatta bağlandı.`,
        ]);
      }
      if (move.promotion) {
        return pickVaried('best_promo', [
          `Piyonu başarıyla terfi ettirerek oyunu kesin olarak lehine çevirdin!`,
          `Terfi hamlesiyle büyük bir güç kazandın, harika oyun!`,
        ]);
      }
      if (afterState.inCheck) {
        return pickVaried('best_check', [
          `Rakip şahı köşeye sıkıştıran keskin ve en doğru şah hamlesi!`,
          `Şah çekerek tempoyu elinde tuttun; konumdaki en etkili devam!`,
          `Baskıyı maksimuma çıkaran yerinde bir şah hamlesi.`,
        ]);
      }
      if (move.captured) {
        return pickVaried('best_cap', [
          `Tertemiz bir taş alışı; maddi ve konumsal üstünlüğü korudun.`,
          `Doğru değişim! Rakibin en etkili taşını tahtadan eksilttin.`,
          `Taş alışını tam yerinde yaparak konumdaki en iyi hamleyi oynadın.`,
          `Hesaplı bir alış! Pozisyonun tamamen senin kontrolünde.`,
        ]);
      }
      if (isEndgame) {
        return pickVaried('best_end', [
          `Oyun sonu tekniği harika! En hassas hamleyi oynadın.`,
          `Oyun sonunda her kare çok kıymetli; tam olması gereken yere oynadın.`,
          `Sakin ama çok güçlü bir oyun sonu hamlesi.`,
        ]);
      }
      if (isOpening && inCenter) {
        return pickVaried('best_open', [
          `Merkezi kontrol eden, gelişimi hızlandıran en doğru açılış hamlesi.`,
          `Taşların rahatça nefes almasını sağlayan güçlü bir başlangıç.`,
          `${dest} karesine yerleşerek merkez hâkimiyetini güçlendirdin.`,
        ]);
      }
      return pickVaried('best_gen', [
        `Bu konumdaki en güçlü devam yolunu yakaladın!`,
        `Motorun da ilk tercihi bu; taşların mükemmel uyum içinde.`,
        `Kesin ve net! Rakibe hiçbir karşı şans bırakmıyorsun.`,
        `Tahtayı çok iyi okuyorsun; en doğru planı uyguladın.`,
        `Üstün pozisyon anlayışı! ${dest} karesi tam isabet.`,
        `Tam kararında bir hamle; hem savunman sağlam hem tehdidin canlı.`,
        `Ritim hiç bozulmuyor, en verimli hamleyi oynadın.`,
      ]);

    case 'excellent':
      if (move.captured) {
        return pickVaried('exc_cap', [
          `Gayet temiz bir alış, avantajını rahatça koruyorsun.`,
          `Sağlam bir taş değişimi; konum hâlâ çok iyi.`,
          `İsabetli alış, planın sorunsuz işliyor.`,
        ]);
      }
      if (inCenter) {
        return pickVaried('exc_center', [
          `${dest} karesi çok aktif; taşlarının etkisi gözle görülür şekilde arttı.`,
          `Merkezi diri tutan çok sağlam bir tercih.`,
          `Pozisyonunu güçlü biçimde destekleyen kaliteli bir hamle.`,
        ]);
      }
      return pickVaried('exc_gen', [
        `Çok sağlam ve dengeli bir hamle; oyunda kontrol sende.`,
        `Akıllıca bir tercih, rakibin işini iyice zorlaştırıyorsun.`,
        `Taş koordinasyonunu güçlendiren etkili bir hamle.`,
        `Güzel fikir! Konumun taze ve tehlikeli kalmaya devam ediyor.`,
        `Oldukça temiz bir oyun, planından sapmadan ilerliyorsun.`,
        `En iyisine neredeyse eşit değerde, gayet kuvvetli bir hamle.`,
      ]);

    case 'good':
      return pickVaried('good', [
        `Fena değil, oyunu dengede tutuyor. Daha keskin olarak ${bestSan} da vardı.`,
        `İşini gören sağlam bir hamle; alternatif olarak ${bestSan} düşünülebilirdi.`,
        `Makul bir tercih. Bir dahaki sefere ${bestSan} seçeneğine de göz atabilirsin.`,
        `Güvenli bir devam. Konumu biraz daha sıkmak için ${bestSan} oynanabilirdi.`,
        `Kötü değil, planın hâlâ ayakta. ${bestSan} biraz daha etkili olurdu.`,
        `Kabul edilebilir bir hamle; tempo kazanmak adına ${bestSan} ilginçti.`,
      ]);

    case 'forced':
      return pickVaried('forced', [
        `Bu konumda başka yasal hamle yoktu.`,
        `Tek çıkış yolu buydu; zorunlu olarak oynandı.`,
        `Şah veya taş sıkışıklığı nedeniyle mecburi hamle.`,
      ]);

    case 'inaccuracy':
      return pickVaried('inaccuracy', [
        `Biraz aceleci oldu; ${bestSan} oynasaydın çok daha rahat ederdin.`,
        `Küçük bir zaman kaybı. ${bestSan} ile taşlarını daha etkili kullanabilirdin.`,
        `Dikkat, rakibe nefes aldırdın! Bunun yerine ${bestSan} daha diri kalırdı.`,
        `Tam kayıp sayılmaz ama ${bestSan} varken biraz pasif kaçtı.`,
        `Ufak bir pürüz! Pozisyonun keskinliğini korumak için ${bestSan} daha iyiydi.`,
        `Rakibe karşı oyun şansı verdin; ${bestSan} çok daha sağlam duruyordu.`,
      ]);

    case 'mistake':
      return pickVaried('mistake', [
        `Eyvah, burada kontrolü kaptırdın! ${bestSan} hamlesiyle üstünlüğünü koruyabilirdin.`,
        `Hatalı bir karar; rakip bu fırsatı değerlendirebilir. Doğrusu ${bestSan} olacaktı.`,
        `Bu hamle konumu zorlaştırdı. Keşke önce ${bestSan} seçeneğini hesaplasaydın.`,
        `Taşların uyumu bozuldu ve rakip öne geçme şansı yakaladı. ${bestSan} çok daha güvenliydi.`,
        `Dikkatli ol! Bu hamle önemli bir fırsat kaybı yarattı. ${bestSan} daha güçlüydü.`,
        `Küçük bir dikkatsizlik ciddi bir açığa dönüştü; ${bestSan} ile durumu toparlayabilirdin.`,
      ]);

    case 'blunder':
      if (playedScore <= -8000) {
        return pickVaried('blunder_mate', [
          `Çok tehlikeli! Rakibe zorunlu mat kapısı açıldı. Mutlaka ${bestSan} ile savunmalıydın!`,
          `Alarm! Bu hamle doğrudan mata gidiyor. ${bestSan} ile şahını koruma altına almalıydın.`,
          `Büyük dikkatsizlik! Rakip şimdi mat ağı kurabilir; ${bestSan} şarttı.`,
        ]);
      }
      if (bestScore >= 300 && playedScore < 100) {
        return pickVaried('blunder_missed', [
          `Çok büyük bir şans kaçtı! ${bestSan} ile oyunu neredeyse kazanıyordun.`,
          `Elindeki kazanç fırsatını bıraktın! ${bestSan} hamlesi rakibi çökertiyordu.`,
          `Altın fırsat elden kaydı! Bir kez daha bak: ${bestSan} çok sert geliyordu.`,
        ]);
      }
      return pickVaried('blunder_gen', [
        `Ağır bir hata! Önemli taş veya büyük avantaj kaybettin. ${bestSan} çok daha doğruydu.`,
        `Eyvah, rakibe bedavadan büyük hediye! ${bestSan} ile taşlarını koruyabilirdin.`,
        `Tahmin etmediğin bir taktik çıktı; bu hamle pahalıya patlıyor. ${bestSan} oynamalıydın.`,
        `Çok kritik bir kayıp! Bundan sonra her hamleden önce rakibin cevaplarına göz at. Doğrusu: ${bestSan}.`,
        `Büyük hata! Konum bir anda tersine döndü; ${bestSan} ile oyunda kalırdın.`,
      ]);

    default:
      return 'Güzel hamle.';
  }
}

interface SacrificeEvaluation {
  isSacrifice: boolean;
  acceptingLosesToMate: boolean;
  isVerifiedWinningSac: boolean;
}

/**
 * ULTRA-STRICT Chess.com-style sacrifice verifier for Brilliant (!!) moves:
 * 1. NEVER pawns or kings.
 * 2. NEVER moves when already up huge material (>= +4) or already mating with other moves.
 * 3. Piece must genuinely be OFFERED (undefended OR attacked by a strictly cheaper piece).
 * 4. Must EITHER:
 *    (a) Force checkmate if the opponent captures the sacrificed piece (e.g. ...Ne3!! -> fxe3 Qh4+ Qxg3#), OR
 *    (b) Survive taking the sacrifice cleanly AND remain decisively better than every non-sacrifice alternative.
 */
function evaluateStrictSacrifice(
  beforeState: GameState,
  playedMove: Move,
  afterState: GameState,
  playedScore: number,
  secondBestScore: number
): SacrificeEvaluation {
  const no = {
    isSacrifice: false,
    acceptingLosesToMate: false,
    isVerifiedWinningSac: false,
  };

  const pieceType = playedMove.piece.type;
  // Strictly exclude pawns and kings
  if (pieceType === 'p' || pieceType === 'k') return no;

  const myColor = playedMove.piece.color;
  const opp = oppositeColor(myColor);
  const movedValue = PIECE_VALUE[pieceType];
  const capturedValue = playedMove.captured
    ? PIECE_VALUE[playedMove.captured.type]
    : 0;

  // Taking an equal or higher-value piece is never a sacrifice
  if (capturedValue >= movedValue) return no;

  // Do NOT award Brilliant when already crushing by +4 or more pawns of material
  const matBefore = computeMaterialDiff(beforeState, myColor);
  if (matBefore >= 4) return no;

  // Opponent must have a legal capture on our moved piece
  const oppMoves = getLegalMoves(afterState);
  const takesOnDest = oppMoves.filter((m) =>
    squaresEqual(m.to, playedMove.to)
  );
  if (takesOnDest.length === 0) return no;

  // Check it's genuinely offered (either undefended OR attacked by a strictly cheaper piece)
  const defendedAfter = isSquareAttacked(
    afterState.board,
    playedMove.to,
    myColor
  );
  const minAttackerValue = Math.min(
    ...takesOnDest.map((m) => PIECE_VALUE[m.piece.type])
  );
  const genuineOffer = !defendedAfter || minAttackerValue < movedValue;
  if (!genuineOffer) return no;

  // Case A: EVERY capture of our offered piece loses to forced checkmate!
  const acceptingLosesToMate = takesOnDest.every((cap) => {
    const afterCap = makeMove(afterState, cap);
    return hasForcedMate(afterCap, myColor, 3);
  });

  // Case A only counts if the second-best move does NOT already force mate
  if (acceptingLosesToMate && secondBestScore < 49000) {
    return {
      isSacrifice: true,
      acceptingLosesToMate: true,
      isVerifiedWinningSac: true,
    };
  }

  // Case B: Non-mate tactical sacrifice — MUST be dramatically superior to second-best move
  // AND actually NOT be a simple trade/blunder (verified via deep score >= +3.0, gap >= +2.2 pawns,
  // and must give check OR directly trap/attack an enemy piece while offered to a strictly cheaper piece)
  const attacksHigherOrQueen =
    getLegalMoves({ ...afterState, turn: myColor }).some((m) => {
      if (!squaresEqual(m.from, playedMove.to)) return false;
      const target = afterState.board[m.to.row][m.to.col];
      return target && target.color === opp && PIECE_VALUE[target.type] > movedValue;
    });

  const isUniqueTacticalSac =
    playedScore >= 300 &&
    secondBestScore <= playedScore - 220 &&
    minAttackerValue < movedValue &&
    (afterState.inCheck || attacksHigherOrQueen) &&
    beforeState.history.length >= 6;

  if (isUniqueTacticalSac) {
    return {
      isSacrifice: true,
      acceptingLosesToMate: false,
      isVerifiedWinningSac: true,
    };
  }

  return no;
}

/**
 * Classifies a played move in Chess.com style using deep quiescence + forced-mate search,
 * opening/gambit recognition, rich varied Turkish commentary, and ultra-strict Brilliant (!!) detection.
 */
export function analyzeMove(
  beforeState: GameState,
  playedMove: Move,
  afterState: GameState,
  ply: number
): MoveAnalysis {
  const color = playedMove.piece.color;
  const san =
    afterState.history[afterState.history.length - 1]?.san ??
    getSanHelper(beforeState, playedMove);

  const opening = matchOpening(afterState.history);
  const openingName = opening.active?.name;

  // 1) Checkmate delivered directly
  if (afterState.status === 'checkmate') {
    const isRealSacMate =
      playedMove.piece.type !== 'p' &&
      playedMove.piece.type !== 'k' &&
      isSquareAttacked(afterState.board, playedMove.to, oppositeColor(color)) &&
      !isSquareAttacked(afterState.board, playedMove.to, color);
    return {
      ply,
      color,
      san,
      classification: isRealSacMate ? 'brilliant' : 'best',
      openingName,
      cpLoss: 0,
      evalBefore: 0,
      evalAfter: 99,
      message: isRealSacMate
        ? 'Muhteşem bir fedayla doğrudan şah mat! Gerçek bir dâhiyane bitiriş.'
        : pickVaried('mate', [
            'Şah mat! Oyunu kusursuz bir darbeyle bitirdin.',
            'Mat! Rakibin şahına kaçacak tek kare bile bırakmadın.',
            'Tebrikler, şah mat! Güzel hesaplanmış bir galibiyet.',
          ]),
    };
  }

  // 2) Exact recognized Gambit / Trap / Opening book move
  if (opening.exact) {
    if (opening.exact.isGambit || opening.exact.isTrap) {
      return {
        ply,
        color,
        san,
        classification: 'gambit',
        openingName: opening.exact.name,
        cpLoss: 0,
        evalBefore: 0,
        evalAfter: 0,
        message: `${opening.exact.name}! ${opening.exact.comment}`,
      };
    }
    return {
      ply,
      color,
      san,
      classification: 'book',
      openingName: opening.exact.name,
      cpLoss: 0,
      evalBefore: 0,
      evalAfter: 0,
      message: `${opening.exact.name}. ${opening.exact.comment}`,
    };
  }

  // Run deep tactical analysis (quiescence + forced-mate + sacrifice trap verification)
  const scored = analyzeTopMoves(beforeState, 2);

  if (scored.length === 0) {
    return {
      ply,
      color,
      san,
      classification: 'good',
      openingName,
      cpLoss: 0,
      evalBefore: 0,
      evalAfter: 0,
      message: 'Güzel hamle.',
    };
  }

  if (scored.length === 1) {
    return {
      ply,
      color,
      san,
      classification: 'forced',
      openingName,
      cpLoss: 0,
      evalBefore: scored[0].score / 100,
      evalAfter: scored[0].score / 100,
      message: buildContextualComment({
        classification: 'forced',
        move: playedMove,
        afterState,
        bestSan: san,
        playedScore: scored[0].score,
        bestScore: scored[0].score,
        ply,
      }),
    };
  }

  const best = scored[0];
  const second = scored[1];
  const playedEntry = scored.find(
    (s) =>
      squaresEqual(s.move.from, playedMove.from) &&
      squaresEqual(s.move.to, playedMove.to) &&
      (s.move.promotion ?? undefined) === (playedMove.promotion ?? undefined)
  );

  const bestScore = best.score;
  const playedScore = playedEntry ? playedEntry.score : second.score - 50;
  const cpLoss = Math.max(0, Math.round(bestScore - playedScore));
  const gapToSecond = bestScore - second.score;

  const isBestMove =
    squaresEqual(best.move.from, playedMove.from) &&
    squaresEqual(best.move.to, playedMove.to) &&
    (best.move.promotion ?? undefined) === (playedMove.promotion ?? undefined);

  const bestSan = getSanHelper(beforeState, best.move);

  // Ultra-strict Brilliant verification
  const sac = evaluateStrictSacrifice(
    beforeState,
    playedMove,
    afterState,
    playedScore,
    second.score
  );

  // Obvious capture of an undefended / strictly higher-value piece (e.g., fxe3 taking a hanging knight)
  // should be Best (★), NOT Great (!)
  const isObviousFreeCapture =
    Boolean(playedMove.captured) &&
    (PIECE_VALUE[playedMove.captured!.type] > PIECE_VALUE[playedMove.piece.type] ||
      !isSquareAttacked(
        beforeState.board,
        playedMove.to,
        oppositeColor(color)
      ));

  let classification: MoveClassification;
  if (sac.isVerifiedWinningSac && cpLoss <= 20) {
    classification = 'brilliant';
  } else if (
    playedScore >= 49000 &&
    second.score < 49000 &&
    playedMove.piece.type !== 'p'
  ) {
    classification = 'great';
  } else if (
    isBestMove &&
    !isObviousFreeCapture &&
    gapToSecond >= 200 &&
    playedScore >= -80 &&
    bestScore < 650
  ) {
    classification = 'great';
  } else if (isBestMove || cpLoss <= 12) {
    classification = 'best';
  } else if (cpLoss <= 45) {
    classification = 'excellent';
  } else if (cpLoss <= 95) {
    classification = 'good';
  } else if (cpLoss <= 180) {
    classification = 'inaccuracy';
  } else if (cpLoss <= 340) {
    classification = 'mistake';
  } else {
    classification = 'blunder';
  }

  const message = buildContextualComment({
    classification,
    move: playedMove,
    afterState,
    bestSan,
    playedScore,
    bestScore,
    ply,
    mateTrap: sac.acceptingLosesToMate,
  });

  return {
    ply,
    color,
    san,
    classification,
    openingName,
    cpLoss,
    evalBefore: Math.max(-20, Math.min(20, bestScore / 100)),
    evalAfter: Math.max(-20, Math.min(20, playedScore / 100)),
    bestMove:
      !isBestMove && cpLoss > 40
        ? { from: best.move.from, to: best.move.to, san: bestSan }
        : undefined,
    message,
  };
}

/**
 * Estimates Chess.com-style accuracy percentage (0..100) for a player.
 */
export function computeAccuracy(
  analyses: Record<number, MoveAnalysis>,
  color: Color
): number | null {
  const entries = Object.values(analyses).filter(
    (a) =>
      a.color === color &&
      a.classification !== 'forced' &&
      a.classification !== 'book' &&
      a.classification !== 'gambit'
  );
  if (entries.length === 0) return null;

  const totalScore = entries.reduce((sum, a) => {
    const moveAcc = Math.max(
      0,
      Math.min(100, 103.1668 * Math.exp(-0.0042 * a.cpLoss) - 3.1668)
    );
    return sum + moveAcc;
  }, 0);

  return Math.round(totalScore / entries.length);
}

export interface PunishLineResult {
  baseState: GameState;
  states: GameState[];
  moves: MoveRecord[];
}

/**
 * Computes the opponent's strongest 2-4 half-move punishment sequence after a mistake/blunder
 * so the board can visually demonstrate "Neden Kötüydü?".
 */
export function computePunishLine(
  stateAfterError: GameState,
  maxPlies = 4
): PunishLineResult {
  const states: GameState[] = [];
  const moves: MoveRecord[] = [];
  let curr = stateAfterError;

  for (let i = 0; i < maxPlies; i++) {
    if (curr.status !== 'playing') break;
    const diff = i === 0 ? 'hard' : 'medium';
    const nextMove = findBestMove(curr, diff);
    if (!nextMove) break;
    const nextState = makeMove(curr, nextMove);
    const rec = nextState.history[nextState.history.length - 1];
    if (!rec) break;
    states.push(nextState);
    moves.push(rec);
    curr = nextState;
    if (nextState.status !== 'playing') break;
  }

  return {
    baseState: stateAfterError,
    states,
    moves,
  };
}

export interface MateLineResult {
  baseState: GameState;
  states: GameState[];
  moves: MoveRecord[];
  tips: string[];
  endsInMate: boolean;
  isScripted: boolean;
}

/**
 * Replays a curated sequence of UCI moves from `baseState` into a live animation payload.
 */
export function buildScriptedMateLine(
  baseState: GameState,
  steps: { uci: string; tip: string }[]
): MateLineResult | null {
  const states: GameState[] = [];
  const moves: MoveRecord[] = [];
  const tips: string[] = [];
  let curr = baseState;

  for (const step of steps) {
    if (curr.status !== 'playing') break;
    if (step.uci.length < 4) return null;
    const files = 'abcdefgh';
    const fromCol = files.indexOf(step.uci[0]);
    const fromRow = 8 - Number(step.uci[1]);
    const toCol = files.indexOf(step.uci[2]);
    const toRow = 8 - Number(step.uci[3]);
    const promo = step.uci.length === 5 ? step.uci[4] : undefined;
    if (
      fromCol < 0 ||
      fromRow < 0 ||
      fromRow > 7 ||
      toCol < 0 ||
      toRow < 0 ||
      toRow > 7
    ) {
      return null;
    }
    const legal = getLegalMoves(curr).find(
      (m) =>
        m.from.row === fromRow &&
        m.from.col === fromCol &&
        m.to.row === toRow &&
        m.to.col === toCol &&
        (!promo || m.promotion === promo)
    );
    if (!legal) return null;
    const nextState = makeMove(curr, legal);
    const rec = nextState.history[nextState.history.length - 1];
    if (!rec) return null;
    states.push(nextState);
    moves.push(rec);
    tips.push(step.tip);
    curr = nextState;
  }

  if (moves.length === 0) return null;
  return {
    baseState,
    states,
    moves,
    tips,
    endsInMate: curr.status === 'checkmate',
    isScripted: true,
  };
}

function getDefenderReplyForMateDemo(state: GameState): Move | null {
  const legal = getLegalMoves(state);
  if (legal.length === 0) return null;
  // Prefer a natural-looking legal move that avoids trivially stalling forever:
  // pick among easy engine moves, or fallback to king/non-blocking move that exposes mate ideas.
  let best: Move | null = null;
  let bestScore = Infinity;
  for (const m of legal) {
    const next = makeMove(state, m);
    if (next.status === 'checkmate') continue;
    const oppLegal = getLegalMoves(next);
    const givesImmediateMate = oppLegal.some(
      (om) => makeMove(next, om).status === 'checkmate'
    );
    let score = evaluatePosition(next) * (state.turn === 'w' ? -1 : 1);
    if (givesImmediateMate) score -= 50; // slight preference to showcase quick mates if already close
    if (m.captured) score -= 0.4;
    if (next.inCheck) score += 0.6;
    if (score < bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best ?? findBestMove(state, 'easy');
}

/**
 * Generates an instructive continuation from a finished lesson position showing how
 * `attackerColor` pushes toward checkmate (real mate search first, then attacking play).
 */
export function computeMatePlan(
  baseState: GameState,
  attackerColor: Color,
  maxPlies = 10
): MateLineResult {
  const states: GameState[] = [];
  const moves: MoveRecord[] = [];
  const tips: string[] = [];
  let curr = baseState;

  for (let i = 0; i < maxPlies; i++) {
    if (curr.status !== 'playing') break;
    let nextMove: Move | null = null;

    if (curr.turn === attackerColor) {
      const legal = getLegalMoves(curr);
      // 1. Immediate mate in 1!
      const mateInOne = legal.find(
        (m) => makeMove(curr, m).status === 'checkmate'
      );
      if (mateInOne) {
        nextMove = mateInOne;
      } else {
        // 2. Strongest attacking move (checks / captures / best move)
        nextMove = findBestMove(curr, 'hard');
      }
    } else {
      nextMove = getDefenderReplyForMateDemo(curr);
    }

    if (!nextMove) break;
    const nextState = makeMove(curr, nextMove);
    const rec = nextState.history[nextState.history.length - 1];
    if (!rec) break;

    let tip = '';
    if (nextState.status === 'checkmate') {
      tip = `ŞAH MAT! ${rec.san} ile oyun sona erdi!`;
    } else if (nextState.inCheck && curr.turn === attackerColor) {
      tip = `${rec.san} ile şah çekerek rakip şahı sıkıştır!`;
    } else if (rec.captured && curr.turn === attackerColor) {
      tip = `${rec.san} ile taş kazanıp saldırı yolunu aç.`;
    } else if (curr.turn === attackerColor) {
      tip = `${rec.san} ile taşlarını şaha doğru geliştir.`;
    } else {
      tip = `Rakip ${rec.san} ile savunmaya çalıştı.`;
    }

    states.push(nextState);
    moves.push(rec);
    tips.push(tip);
    curr = nextState;
    if (nextState.status !== 'playing') break;
  }

  return {
    baseState,
    states,
    moves,
    tips,
    endsInMate: curr.status === 'checkmate',
    isScripted: false,
  };
}
