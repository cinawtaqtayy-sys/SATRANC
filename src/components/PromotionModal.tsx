import { Crown } from 'lucide-react';
import React from 'react';
import { Color, PieceStyle, PieceType } from '../chess/types';
import { ChessPiece, PIECE_NAMES_TR } from './ChessPiece';

interface PromotionModalProps {
  color: Color;
  pieceStyle?: PieceStyle;
  onSelect: (piece: Exclude<PieceType, 'p' | 'k'>) => void;
  onCancel: () => void;
}

const OPTIONS: { type: Exclude<PieceType, 'p' | 'k'>; value: number }[] = [
  { type: 'q', value: 9 },
  { type: 'r', value: 5 },
  { type: 'b', value: 3 },
  { type: 'n', value: 3 },
];

export function PromotionModal({
  color,
  pieceStyle = 'classic',
  onSelect,
  onCancel,
}: PromotionModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/68 backdrop-blur-[3px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Terfi taşı seçin"
      onClick={onCancel}
    >
      <div
        className="animate-modal-in bg-[#24201B] border border-[#C99B42]/55 rounded-xl p-6 shadow-[0_24px_60px_rgba(0,0,0,0.65),0_0_26px_rgba(201,155,66,0.18)] max-w-sm w-full"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-center mb-2.5">
          <div className="w-10 h-10 rounded-full bg-[#C99B42]/18 border border-[#C99B42]/55 flex items-center justify-center animate-trophy-glow">
            <Crown className="w-5 h-5 text-[#F0C66B]" />
          </div>
        </div>
        <h2
          className="text-xl font-semibold text-[#F5EFE3] text-center mb-1"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Piyon Terfisi
        </h2>
        <p className="text-xs text-[#A89E8E] text-center mb-5">
          Dönüştürmek istediğiniz taşı seçin
        </p>

        <div className="grid grid-cols-4 gap-2.5">
          {OPTIONS.map(({ type, value }, idx) => (
            <button
              key={type}
              type="button"
              onClick={() => onSelect(type)}
              className={`animate-promo-card group flex flex-col items-center gap-1 py-3 px-1.5 rounded-lg border transition-all active:scale-[0.94] hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C99B42] ${
                type === 'q'
                  ? 'bg-[#332B1F] hover:bg-[#3F3424] border-[#C99B42]/70 hover:border-[#F0C66B] shadow-[0_0_14px_rgba(201,155,66,0.18)]'
                  : 'bg-[#2E2922] hover:bg-[#3B342B] border-[#443C32] hover:border-[#C99B42]'
              }`}
              style={{ '--delay': `${idx * 0.045}s` } as React.CSSProperties}
            >
              <ChessPiece
                type={type}
                color={color}
                pieceStyle={pieceStyle}
                className="w-11 h-11 transition-transform duration-150 group-hover:scale-110"
              />
              <span className="text-xs font-semibold text-[#EFE9DE] whitespace-nowrap">
                {PIECE_NAMES_TR[type]}
              </span>
              <span className="text-[10px] font-mono text-[#A89E8E] tabular-nums">
                {value} puan
              </span>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onCancel}
          className="w-full mt-4 py-2 px-4 text-xs font-medium text-[#C8BEAE] hover:text-[#EFE9DE] transition-colors"
        >
          Vazgeç
        </button>
      </div>
    </div>
  );
}
