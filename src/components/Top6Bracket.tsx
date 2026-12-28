import { Crown, Maximize2, Swords, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { BracketSlot, BracketSlotId, Top6Bracket } from '../tournament/types';

interface Top6BracketProps {
  bracket: Top6Bracket;
  isAdmin?: boolean;
  onSelectWinner?: (slotId: BracketSlotId, winner: string) => void;
  onOpenMatchRoom?: (slotId: BracketSlotId) => void;
  onJoinRoomCode?: (code: string) => void;
  compact?: boolean;
}

function SlotCard({
  slot,
  badgeA,
  badgeB,
  isAdmin,
  onSelectWinner,
  onOpenMatchRoom,
  onJoinRoomCode,
}: {
  slot: BracketSlot;
  badgeA?: string;
  badgeB?: string;
  isAdmin?: boolean;
  onSelectWinner?: (slotId: BracketSlotId, winner: string) => void;
  onOpenMatchRoom?: (slotId: BracketSlotId) => void;
  onJoinRoomCode?: (code: string) => void;
}) {
  const ready = Boolean(slot.a && slot.b);

  const renderTeam = (team: string, placeholder: string, badge?: string) => {
    const isWinner = Boolean(team && slot.winner === team);
    const isLoser = Boolean(team && slot.winner && slot.winner !== team);
    const clickable = isAdmin && ready && Boolean(team);

    return (
      <button
        type="button"
        disabled={!clickable}
        onClick={() => {
          if (!clickable || !onSelectWinner) return;
          onSelectWinner(slot.id, isWinner ? '' : team);
        }}
        className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-left transition-colors ${
          isWinner
            ? 'bg-[#3A301F] text-[#F5EFE3]'
            : isLoser
              ? 'bg-[#181613] text-[#726A5E] line-through'
              : 'bg-[#181613] text-[#EFE9DE]'
        } ${clickable ? 'hover:bg-[#2E2922] cursor-pointer' : 'cursor-default'}`}
      >
        <span className="flex items-center gap-1.5 min-w-0">
          {badge && (
            <span className="font-mono text-[9px] text-[#C99B42] shrink-0">
              {badge}
            </span>
          )}
          <span className="font-mono text-xs font-semibold truncate">
            {team || (
              <span className="font-sans font-normal text-[11px] text-[#7A7265]">
                {placeholder}
              </span>
            )}
          </span>
        </span>
        {isWinner && <Crown className="w-3 h-3 text-[#C99B42] shrink-0" />}
      </button>
    );
  };

  return (
    <div className="rounded-lg border border-[#3B342B] bg-[#181613] overflow-hidden min-w-[144px]">
      <div className="flex items-center justify-between gap-1 px-2 py-1 bg-[#24201B] border-b border-[#302B24]">
        <span className="text-[10px] font-medium text-[#A89E8E] truncate">
          {slot.label}
        </span>
        {slot.roomCode ? (
          <button
            type="button"
            onClick={() => onJoinRoomCode?.(slot.roomCode)}
            className="font-mono text-[10px] text-[#C99B42] hover:underline shrink-0"
            title="Odaya git"
          >
            {slot.roomCode}
          </button>
        ) : (
          isAdmin &&
          ready &&
          onOpenMatchRoom && (
            <button
              type="button"
              onClick={() => onOpenMatchRoom(slot.id)}
              className="flex items-center gap-0.5 text-[10px] text-[#C99B42] hover:text-[#E0B764] shrink-0"
              title="Canlı maç odası aç"
            >
              <Swords className="w-2.5 h-2.5" />
              Oda
            </button>
          )
        )}
      </div>

      <div className="divide-y divide-[#2B2620]">
        {renderTeam(
          slot.a,
          slot.id === 'final' ? 'YF 1 Galibi' : 'Bekleniyor',
          badgeA
        )}
        {renderTeam(
          slot.b,
          slot.id === 'sf1'
            ? 'ÇF 2 Galibi'
            : slot.id === 'sf2'
              ? 'ÇF 1 Galibi'
              : slot.id === 'final'
                ? 'YF 2 Galibi'
                : 'Bekleniyor',
          badgeB
        )}
      </div>
    </div>
  );
}

function BracketTree({
  bracket,
  isAdmin,
  onSelectWinner,
  onOpenMatchRoom,
  onJoinRoomCode,
}: Omit<Top6BracketProps, 'compact'>) {
  return (
    <div className="flex items-center gap-3 min-w-max py-2 px-1">
      {/* Round 1: Play-In (Çeyrek Final) */}
      <div className="flex flex-col justify-around gap-10 w-[156px]">
        <div className="space-y-1">
          <div className="text-[10px] font-medium text-[#9E9484] uppercase tracking-wider px-1">
            Çeyrek Final
          </div>
          <SlotCard
            slot={bracket.slots.qf2}
            badgeA="#4"
            badgeB="#5"
            isAdmin={isAdmin}
            onSelectWinner={onSelectWinner}
            onOpenMatchRoom={onOpenMatchRoom}
            onJoinRoomCode={onJoinRoomCode}
          />
        </div>
        <SlotCard
          slot={bracket.slots.qf1}
          badgeA="#3"
          badgeB="#6"
          isAdmin={isAdmin}
          onSelectWinner={onSelectWinner}
          onOpenMatchRoom={onOpenMatchRoom}
          onJoinRoomCode={onJoinRoomCode}
        />
      </div>

      {/* Connector 1 */}
      <div className="w-4 flex flex-col justify-around h-[180px] shrink-0" aria-hidden="true">
        <div className="h-[1px] bg-[#4A4136] w-full" />
        <div className="h-[1px] bg-[#4A4136] w-full" />
      </div>

      {/* Round 2: Semi-Finals (#1 & #2 get BYE) */}
      <div className="flex flex-col justify-around gap-6 w-[160px]">
        <div className="space-y-1">
          <div className="text-[10px] font-medium text-[#9E9484] uppercase tracking-wider px-1">
            Yarı Final
          </div>
          <SlotCard
            slot={bracket.slots.sf1}
            badgeA="#1 BAY"
            isAdmin={isAdmin}
            onSelectWinner={onSelectWinner}
            onOpenMatchRoom={onOpenMatchRoom}
            onJoinRoomCode={onJoinRoomCode}
          />
        </div>
        <SlotCard
          slot={bracket.slots.sf2}
          badgeA="#2 BAY"
          isAdmin={isAdmin}
          onSelectWinner={onSelectWinner}
          onOpenMatchRoom={onOpenMatchRoom}
          onJoinRoomCode={onJoinRoomCode}
        />
      </div>

      {/* Connector 2 */}
      <div className="relative w-5 h-[132px] shrink-0" aria-hidden="true">
        <div className="absolute top-0 left-0 right-1/2 h-[1px] bg-[#4A4136]" />
        <div className="absolute bottom-0 left-0 right-1/2 h-[1px] bg-[#4A4136]" />
        <div className="absolute top-0 bottom-0 left-1/2 w-[1px] bg-[#4A4136]" />
        <div className="absolute top-1/2 left-1/2 right-0 h-[1px] bg-[#C99B42]/70" />
      </div>

      {/* Round 3: Final */}
      <div className="w-[158px] space-y-1">
        <div className="text-[10px] font-medium text-[#C99B42] uppercase tracking-wider px-1">
          Final
        </div>
        <SlotCard
          slot={bracket.slots.final}
          isAdmin={isAdmin}
          onSelectWinner={onSelectWinner}
          onOpenMatchRoom={onOpenMatchRoom}
          onJoinRoomCode={onJoinRoomCode}
        />
      </div>

      {/* Connector 3 */}
      <div className="w-4 h-[1px] bg-[#C99B42] shrink-0" aria-hidden="true" />

      {/* Champion */}
      <div className="w-[132px] p-3 rounded-xl bg-[#2B2318] border border-[#C99B42]/80 text-center space-y-1 shrink-0">
        <Crown className="w-5 h-5 text-[#C99B42] mx-auto" />
        <div className="text-[10px] uppercase tracking-wider text-[#D6B16A]">
          Şampiyon
        </div>
        <div className="font-mono text-sm font-bold text-[#F5EFE3] truncate">
          {bracket.champion || '—'}
        </div>
      </div>
    </div>
  );
}

export function Top6BracketView({
  bracket,
  isAdmin = false,
  onSelectWinner,
  onOpenMatchRoom,
  onJoinRoomCode,
  compact = true,
}: Top6BracketProps) {
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded]);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-[#F5EFE3] truncate">
            {bracket.title}
          </div>
          {isAdmin && (
            <div className="text-[10px] text-[#9E9484]">
              Kazanan şubeye tıklayarak bir üst tura taşıyın.
            </div>
          )}
        </div>
        {compact && (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="flex items-center gap-1 px-2 py-1 rounded bg-[#181613] hover:bg-[#2A251F] border border-[#352F27] text-[10px] text-[#CFC6B8] shrink-0 transition-colors"
            title="Tam şemayı büyüt"
          >
            <Maximize2 className="w-3 h-3 text-[#C99B42]" />
            Büyüt
          </button>
        )}
      </div>

      {/* Horizontal scroll container inside side panel */}
      <div className="overflow-x-auto moves-scroll rounded-lg bg-[#1C1915] border border-[#302B24] p-2">
        <BracketTree
          bracket={bracket}
          isAdmin={isAdmin}
          onSelectWinner={onSelectWinner}
          onOpenMatchRoom={onOpenMatchRoom}
          onJoinRoomCode={onJoinRoomCode}
        />
      </div>

      {/* Wide modal for crisp full-bracket view */}
      {expanded && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setExpanded(false)}
        >
          <div
            className="w-full max-w-[920px] bg-[#211E1A] border border-[#3B342B] rounded-2xl p-5 sm:p-6 shadow-2xl space-y-4 animate-modal-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3
                  className="text-xl font-semibold text-[#F5EFE3]"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {bracket.title}
                </h3>
                <p className="text-xs text-[#9E9484]">
                  #1 ve #2 doğrudan yarı finalde (BAY) · #3 vs #6 · #4 vs #5
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="p-1.5 rounded-lg bg-[#181613] hover:bg-[#2E2922] text-[#CFC6B8] border border-[#352F27]"
                aria-label="Kapat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-x-auto moves-scroll rounded-xl bg-[#181613] border border-[#302B24] p-4 flex justify-center">
              <BracketTree
                bracket={bracket}
                isAdmin={isAdmin}
                onSelectWinner={onSelectWinner}
                onOpenMatchRoom={onOpenMatchRoom}
                onJoinRoomCode={(code) => {
                  setExpanded(false);
                  onJoinRoomCode?.(code);
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
