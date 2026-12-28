import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CLASSIFICATION_META } from '../chess/coach';
import { FILES, RANKS, findKing, squaresEqual } from '../chess/engine';
import {
  BoardTheme,
  Color,
  Move,
  MoveClassification,
  Piece,
  PieceStyle,
  PieceType,
  Square,
} from '../chess/types';
import { ChessPiece, PIECE_NAMES_TR } from './ChessPiece';

export const BOARD_THEMES: Record<
  BoardTheme,
  {
    label: string;
    light: string;
    dark: string;
    frame: string;
    frameBorder: string;
    highlightLight: string;
    highlightDark: string;
    selectedLight: string;
    selectedDark: string;
    coordLight: string;
    coordDark: string;
  }
> = {
  walnut: {
    label: 'Ceviz',
    light: '#E8D8BE',
    dark: '#8C6239',
    frame: '#3B2819',
    frameBorder: '#573D28',
    highlightLight: '#D8CC7B',
    highlightDark: '#A89344',
    selectedLight: '#C9B95B',
    selectedDark: '#9A8635',
    coordLight: '#8C6239',
    coordDark: '#E8D8BE',
  },
  emerald: {
    label: 'Yeşil',
    light: '#EBE9D8',
    dark: '#52795A',
    frame: '#263829',
    frameBorder: '#3C5440',
    highlightLight: '#E1DA7A',
    highlightDark: '#9AB056',
    selectedLight: '#D4CA5E',
    selectedDark: '#869F42',
    coordLight: '#52795A',
    coordDark: '#EBE9D8',
  },
  slate: {
    label: 'Arduvaz',
    light: '#DFE4EA',
    dark: '#5B6E82',
    frame: '#262E37',
    frameBorder: '#3C4855',
    highlightLight: '#DCE08E',
    highlightDark: '#8FA368',
    selectedLight: '#CFD472',
    selectedDark: '#7C9354',
    coordLight: '#5B6E82',
    coordDark: '#DFE4EA',
  },
  oak: {
    label: 'Meşe',
    light: '#F4E5C8',
    dark: '#B57B3F',
    frame: '#4B2E14',
    frameBorder: '#6C4621',
    highlightLight: '#F3DF7F',
    highlightDark: '#C99B3B',
    selectedLight: '#E9CD5E',
    selectedDark: '#BA892C',
    coordLight: '#A86E34',
    coordDark: '#F4E5C8',
  },
  ocean: {
    label: 'Okyanus',
    light: '#E3EEF3',
    dark: '#41768D',
    frame: '#1D333D',
    frameBorder: '#2D4D5C',
    highlightLight: '#DCE798',
    highlightDark: '#75A57A',
    selectedLight: '#CEE07A',
    selectedDark: '#639468',
    coordLight: '#41768D',
    coordDark: '#E3EEF3',
  },
};

interface ChessBoardProps {
  board: (Piece | null)[][];
  turn: Color;
  inCheck: boolean;
  flipped: boolean;
  theme: BoardTheme;
  pieceStyle?: PieceStyle;
  selectedSquare: Square | null;
  legalMovesForSelected: Move[];
  lastMove: { from: Square; to: Square } | null;
  lastMoveCapture?: boolean;
  lastMoveCapturedType?: PieceType;
  lastMoveCastle?: boolean;
  lastMovePieceType?: PieceType;
  lastMovePromotion?: boolean;
  isCheckmate?: boolean;
  moveKey?: number;
  hintMove: { from: Square; to: Square } | null;
  coachArrow?: { from: Square; to: Square } | null;
  punishArrow?: { from: Square; to: Square } | null;
  moveBadge?: { square: Square; classification: MoveClassification } | null;
  evaluation?: number;
  showEvalBar?: boolean;
  interactive: boolean;
  canPickPiece: (piece: Piece) => boolean;
  onSquareClick: (sq: Square) => void;
  onAttemptMove: (from: Square, to: Square) => void;
  onPiecePickup?: () => void;
  onAnnotation?: () => void;
}

interface DragState {
  from: Square;
  piece: Piece;
  clientX: number;
  clientY: number;
  moved: boolean;
}

interface UserArrow {
  from: Square;
  to: Square;
  color: string;
  key: string;
}

interface UserRing {
  square: Square;
  color: string;
  key: string;
}

function resolveAnnotationColor(e: { shiftKey?: boolean; altKey?: boolean; ctrlKey?: boolean; metaKey?: boolean }): string {
  if (e.shiftKey) return 'rgba(105, 179, 76, 0.9)'; // Green
  if (e.altKey) return 'rgba(224, 79, 74, 0.9)'; // Red
  if (e.ctrlKey || e.metaKey) return 'rgba(75, 156, 226, 0.9)'; // Blue
  return 'rgba(229, 155, 40, 0.92)'; // Amber
}

function ChessBoardBase({
  board,
  turn,
  inCheck,
  flipped,
  theme,
  pieceStyle = 'classic',
  selectedSquare,
  legalMovesForSelected,
  lastMove,
  lastMoveCapture = false,
  lastMoveCapturedType,
  lastMoveCastle = false,
  lastMovePieceType,
  lastMovePromotion = false,
  isCheckmate = false,
  moveKey = 0,
  hintMove,
  coachArrow = null,
  punishArrow = null,
  moveBadge = null,
  evaluation = 0,
  showEvalBar = true,
  interactive,
  canPickPiece,
  onSquareClick,
  onAttemptMove,
  onPiecePickup,
  onAnnotation,
}: ChessBoardProps) {
  const palette = BOARD_THEMES[theme];
  const boardRef = useRef<HTMLDivElement>(null);
  const dragGhostRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const hoverSqRef = useRef<Square | null>(null);
  const boardRectRef = useRef<DOMRect | null>(null);
  const pickupPlayedRef = useRef(false);
  const prevMoveKeyRef = useRef(moveKey);
  const rightDragRef = useRef<{ from: Square; color: string } | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [hoverSquare, setHoverSquare] = useState<Square | null>(null);
  const [shakeMode, setShakeMode] = useState<'none' | 'light' | 'heavy'>('none');
  const [userArrows, setUserArrows] = useState<UserArrow[]>([]);
  const [userRings, setUserRings] = useState<UserRing[]>([]);
  const [previewArrow, setPreviewArrow] = useState<UserArrow | null>(null);

  // Clear tactical annotations whenever a new move is made
  useEffect(() => {
    setUserArrows([]);
    setUserRings([]);
    setPreviewArrow(null);
  }, [moveKey]);

  // Subtle board impact shake on captures, checks, and checkmate
  useEffect(() => {
    if (moveKey === prevMoveKeyRef.current) return;
    prevMoveKeyRef.current = moveKey;
    if (moveKey === 0) return;

    let mode: 'none' | 'light' | 'heavy' = 'none';
    if (isCheckmate || lastMoveCapturedType === 'q') {
      mode = 'heavy';
    } else if (inCheck) {
      mode = 'light';
    } else if (lastMoveCapture) {
      mode = 'light';
    }
    if (mode === 'none') return;

    setShakeMode(mode);
    const id = window.setTimeout(
      () => setShakeMode('none'),
      mode === 'heavy' ? 400 : 260
    );
    return () => window.clearTimeout(id);
  }, [moveKey, isCheckmate, inCheck, lastMoveCapture, lastMoveCapturedType]);

  // Compute castling rook origin/destination so the rook also gets a golden sweep & connecting streak
  const castleRookSquares = useMemo(() => {
    if (!lastMoveCastle || !lastMove) return null;
    const row = lastMove.to.row;
    if (lastMove.to.col === 6) {
      return { from: { row, col: 7 }, to: { row, col: 5 } };
    }
    if (lastMove.to.col === 2) {
      return { from: { row, col: 0 }, to: { row, col: 3 } };
    }
    return null;
  }, [lastMoveCastle, lastMove]);

  // Scale capture burst intensity by captured piece value
  const captureSparks = useMemo(() => {
    const isQueen = lastMoveCapturedType === 'q';
    const isMajorOrMinor =
      lastMoveCapturedType === 'r' ||
      lastMoveCapturedType === 'b' ||
      lastMoveCapturedType === 'n';
    const count = isQueen ? 14 : isMajorOrMinor ? 10 : 8;
    const baseDist = isQueen ? 38 : isMajorOrMinor ? 32 : 26;
    return Array.from({ length: count }, (_, i) => {
      const angle = (i / count) * Math.PI * 2 + (isQueen ? 0.15 : 0);
      const dist = baseDist + (i % 2 === 0 ? 5 : -3);
      return {
        tx: Math.round(Math.cos(angle) * dist),
        ty: Math.round(Math.sin(angle) * dist),
        size: isQueen && i % 2 === 0 ? 7 : isMajorOrMinor && i % 3 === 0 ? 6 : 5,
        color:
          isQueen && i % 2 === 0
            ? '#FDE68A'
            : i % 3 === 0
              ? '#FFF6DF'
              : '#F6C96E',
        delay: `${(i % 4) * 0.02}s`,
        dur: isQueen ? '560ms' : '460ms',
      };
    });
  }, [lastMoveCapturedType]);

  const kingInCheckSq = useMemo(
    () => (inCheck ? findKing(board, turn) : null),
    [board, inCheck, turn]
  );

  // Subtle radial glow on the board frame for dramatic states
  const frameGlowStyle = useMemo(() => {
    if (isCheckmate) {
      return '0 22px 54px rgba(0,0,0,0.58), 0 0 28px rgba(239,68,68,0.34)';
    }
    if (moveBadge?.classification === 'brilliant') {
      return '0 22px 54px rgba(0,0,0,0.55), 0 0 28px rgba(27,172,166,0.42)';
    }
    if (moveBadge?.classification === 'gambit') {
      return '0 22px 54px rgba(0,0,0,0.55), 0 0 24px rgba(142,107,201,0.36)';
    }
    if (inCheck) {
      return '0 20px 50px rgba(0,0,0,0.52), 0 0 20px rgba(220,38,38,0.28)';
    }
    return '0 20px 50px rgba(0,0,0,0.48)';
  }, [isCheckmate, inCheck, moveBadge]);

  const rowOrder = useMemo(
    () => (flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7]),
    [flipped]
  );
  const colOrder = useMemo(
    () => (flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7]),
    [flipped]
  );

  const getSquareFromPoint = (clientX: number, clientY: number): Square | null => {
    const rect = boardRectRef.current ?? boardRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return null;
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    if (x < 0 || y < 0 || x >= rect.width || y >= rect.height) return null;
    const visualCol = Math.floor((x / rect.width) * 8);
    const visualRow = Math.floor((y / rect.height) * 8);
    const row = flipped ? 7 - visualRow : visualRow;
    const col = flipped ? 7 - visualCol : visualCol;
    if (row < 0 || row > 7 || col < 0 || col > 7) return null;
    return { row, col };
  };

  const applyGhostPosition = (clientX: number, clientY: number) => {
    const el = dragGhostRef.current;
    if (!el) return;
    el.style.transform = `translate3d(${clientX}px, ${clientY}px, 0) translate(-50%, -64%) scale(1.1) rotate(-2deg)`;
  };

  const handlePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    sq: Square,
    piece: Piece | null
  ) => {
    // Right-click starts tactical annotation (arrow or circle ring)
    if (e.button === 2) {
      e.preventDefault();
      boardRectRef.current = boardRef.current?.getBoundingClientRect() ?? null;
      const color = resolveAnnotationColor(e);
      rightDragRef.current = { from: sq, color };
      setPreviewArrow(null);
      return;
    }

    if (e.button !== 0) return;

    // Left-click clears any drawn tactical annotations
    if (userArrows.length > 0 || userRings.length > 0) {
      setUserArrows([]);
      setUserRings([]);
    }

    if (!interactive) return;

    // If clicking a valid target of already selected square, delegate cleanly to click
    const isLegalTarget = legalMovesForSelected.some((m) =>
      squaresEqual(m.to, sq)
    );
    if (selectedSquare && isLegalTarget) {
      onSquareClick(sq);
      return;
    }

    if (piece && canPickPiece(piece)) {
      e.currentTarget.setPointerCapture(e.pointerId);
      boardRectRef.current = boardRef.current?.getBoundingClientRect() ?? null;
      pickupPlayedRef.current = false;
      const initialDrag: DragState = {
        from: sq,
        piece,
        clientX: e.clientX,
        clientY: e.clientY,
        moved: false,
      };
      dragRef.current = initialDrag;
      hoverSqRef.current = sq;
      setDrag(initialDrag);
      setHoverSquare(sq);
      if (!squaresEqual(selectedSquare, sq)) {
        onSquareClick(sq);
      }
    } else {
      onSquareClick(sq);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (rightDragRef.current) {
      const target = getSquareFromPoint(e.clientX, e.clientY);
      if (target && !squaresEqual(target, rightDragRef.current.from)) {
        setPreviewArrow((prev) =>
          prev && squaresEqual(prev.to, target)
            ? prev
            : {
                from: rightDragRef.current!.from,
                to: target,
                color: rightDragRef.current!.color,
                key: 'preview',
              }
        );
      } else {
        setPreviewArrow((prev) => (prev ? null : prev));
      }
      return;
    }
    const curr = dragRef.current;
    if (!curr) return;
    const dist = Math.hypot(e.clientX - curr.clientX, e.clientY - curr.clientY);
    const shouldStartDrag = !curr.moved && dist > 5;
    if (shouldStartDrag) {
      const nextDrag: DragState = {
        ...curr,
        clientX: e.clientX,
        clientY: e.clientY,
        moved: true,
      };
      dragRef.current = nextDrag;
      if (!pickupPlayedRef.current) {
        pickupPlayedRef.current = true;
        onPiecePickup?.();
      }
      setDrag(nextDrag);
    } else if (curr.moved) {
      curr.clientX = e.clientX;
      curr.clientY = e.clientY;
      applyGhostPosition(e.clientX, e.clientY);
    }
    const nextHover = getSquareFromPoint(e.clientX, e.clientY);
    if (!squaresEqual(hoverSqRef.current, nextHover)) {
      hoverSqRef.current = nextHover;
      setHoverSquare(nextHover);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button === 2 && rightDragRef.current) {
      const { from, color } = rightDragRef.current;
      rightDragRef.current = null;
      boardRectRef.current = null;
      setPreviewArrow(null);
      const target = getSquareFromPoint(e.clientX, e.clientY);
      if (!target) return;
      if (squaresEqual(from, target)) {
        const key = `${target.row}-${target.col}`;
        setUserRings((prev) => {
          const exists = prev.find((r) => r.key === key && r.color === color);
          if (exists) return prev.filter((r) => r.key !== key);
          return [...prev.filter((r) => r.key !== key), { square: target, color, key }];
        });
      } else {
        const key = `${from.row}-${from.col}-${target.row}-${target.col}`;
        setUserArrows((prev) => {
          const exists = prev.find((a) => a.key === key && a.color === color);
          if (exists) return prev.filter((a) => a.key !== key);
          return [...prev.filter((a) => a.key !== key), { from, to: target, color, key }];
        });
      }
      onAnnotation?.();
      return;
    }
    const curr = dragRef.current;
    if (!curr) return;
    const targetSq = getSquareFromPoint(e.clientX, e.clientY);
    const { from, moved } = curr;
    dragRef.current = null;
    hoverSqRef.current = null;
    boardRectRef.current = null;
    pickupPlayedRef.current = false;
    setDrag(null);
    setHoverSquare(null);
    if (moved && targetSq && !squaresEqual(from, targetSq)) {
      onAttemptMove(from, targetSq);
    }
  };

  const handlePointerCancel = () => {
    rightDragRef.current = null;
    dragRef.current = null;
    hoverSqRef.current = null;
    boardRectRef.current = null;
    setPreviewArrow(null);
    pickupPlayedRef.current = false;
    setDrag(null);
    setHoverSquare(null);
  };

  const getVisualCenter = (sq: Square) => {
    const vCol = flipped ? 7 - sq.col : sq.col;
    const vRow = flipped ? 7 - sq.row : sq.row;
    return { x: vCol * 12.5 + 6.25, y: vRow * 12.5 + 6.25 };
  };

  // Map eval (-10..+10 pawns) smoothly to 4..96% white fill
  const whitePercent = useMemo(() => {
    const clamped = Math.max(-10, Math.min(10, evaluation));
    return Math.round(50 + Math.tanh(clamped / 4.2) * 46);
  }, [evaluation]);

  const evalDisplay = useMemo(() => {
    if (Math.abs(evaluation) >= 50) return evaluation > 0 ? '+M' : '-M';
    if (Math.abs(evaluation) < 0.05) return '0.0';
    return `${evaluation > 0 ? '+' : ''}${evaluation.toFixed(1)}`;
  }, [evaluation]);

  return (
    <div className="flex items-stretch gap-2 w-full h-full">
      {showEvalBar && (
        <div
          className="relative w-3.5 sm:w-4 shrink-0 rounded-[5px] overflow-hidden border bg-[#25211C] flex flex-col justify-between select-none transition-shadow duration-300"
          style={{
            borderColor:
              Math.abs(evaluation) >= 50
                ? 'rgba(201, 155, 66, 0.85)'
                : Math.abs(evaluation) >= 4
                  ? 'rgba(201, 155, 66, 0.45)'
                  : '#3B342B',
            boxShadow:
              Math.abs(evaluation) >= 50
                ? '0 0 12px rgba(201, 155, 66, 0.42)'
                : 'none',
          }}
          aria-label={`Konum değerlendirmesi ${evalDisplay}`}
          title={`Konum değerlendirmesi: ${evalDisplay}`}
        >
          {/* White portion anchored bottom if not flipped, top if flipped */}
          <div
            className="w-full bg-[#EFE9DC] transition-[height] duration-300 ease-out"
            style={{
              height: `${whitePercent}%`,
              marginTop: flipped ? 0 : 'auto',
            }}
          />
          {Math.abs(evaluation) >= 3 && (
            <div
              className="pointer-events-none absolute inset-x-0 h-16 animate-eval-sheen"
              style={{
                background:
                  Math.abs(evaluation) >= 50
                    ? 'linear-gradient(180deg, transparent 0%, rgba(251, 191, 36, 0.55) 50%, transparent 100%)'
                    : 'linear-gradient(180deg, transparent 0%, rgba(255, 255, 255, 0.34) 50%, transparent 100%)',
              }}
              aria-hidden="true"
            />
          )}
          <span
            className={`absolute left-1/2 -translate-x-1/2 font-mono text-[8px] font-semibold tabular-nums leading-none pointer-events-none ${
              evaluation >= 0
                ? flipped
                  ? 'top-1 text-[#25211C]'
                  : 'bottom-1 text-[#25211C]'
                : flipped
                  ? 'bottom-1 text-[#EFE9DC]'
                  : 'top-1 text-[#EFE9DC]'
            }`}
          >
            {Math.abs(evaluation) >= 50
              ? 'M'
              : Math.abs(evaluation).toFixed(0)}
          </span>
        </div>
      )}

      <div
        className={`relative flex-1 aspect-square rounded-[10px] p-1.5 sm:p-2 board-wood-grain animate-board-enter transition-[background-color,border-color,box-shadow] duration-300 select-none touch-none ${
          shakeMode === 'heavy'
            ? 'animate-board-shake-heavy'
            : shakeMode === 'light'
              ? 'animate-board-shake'
              : ''
        }`}
        style={{
          backgroundColor: palette.frame,
          border: `1px solid ${palette.frameBorder}`,
          boxShadow: frameGlowStyle,
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div
          ref={boardRef}
          className="relative grid grid-cols-8 grid-rows-8 w-full h-full rounded-[4px] overflow-hidden shadow-[inset_0_0_0_1px_rgba(0,0,0,0.28)]"
          role="grid"
          aria-label="Satranç tahtası"
        >
          {rowOrder.map((row, vRow) =>
            colOrder.map((col, vCol) => {
              const sq: Square = { row, col };
              const piece = board[row][col];
              const isLight = (row + col) % 2 === 0;
              const isSelected = squaresEqual(selectedSquare, sq);
              const isLastFrom = lastMove && squaresEqual(lastMove.from, sq);
              const isLastTo = lastMove && squaresEqual(lastMove.to, sq);
              const isLast = Boolean(isLastFrom || isLastTo);
              const legalTarget = legalMovesForSelected.find((m) =>
                squaresEqual(m.to, sq)
              );
              const isCaptureTarget = Boolean(
                legalTarget && (piece || legalTarget.isEnPassant)
              );
              const isCheckSq = squaresEqual(kingInCheckSq, sq);
              const isDragOrigin = drag?.moved && squaresEqual(drag.from, sq);
              const isDragHover =
                drag?.moved &&
                squaresEqual(hoverSquare, sq) &&
                Boolean(legalTarget);

              // Slide offset for last-moved piece (visual delta from origin to target)
              let slideStyle: React.CSSProperties | undefined;
              if (isLastTo && lastMove && !drag?.moved) {
                const rawDx = lastMove.from.col - lastMove.to.col;
                const rawDy = lastMove.from.row - lastMove.to.row;
                const visualDx = (flipped ? -rawDx : rawDx) * 100;
                const visualDy = (flipped ? -rawDy : rawDy) * 100;
                slideStyle = {
                  '--dx': `${visualDx}%`,
                  '--dy': `${visualDy}%`,
                } as React.CSSProperties;
              }

              let bg = isLight ? palette.light : palette.dark;
              if (isSelected) {
                bg = isLight ? palette.selectedLight : palette.selectedDark;
              } else if (isLast) {
                bg = isLight ? palette.highlightLight : palette.highlightDark;
              }

              const coordColor = isLight ? palette.coordLight : palette.coordDark;
              const showRank = vCol === 0;
              const showFile = vRow === 7;
              const pieceLabel = piece
                ? `${piece.color === 'w' ? 'Beyaz' : 'Siyah'} ${PIECE_NAMES_TR[piece.type]}`
                : 'Boş';

              return (
                <button
                  key={`${row}-${col}`}
                  type="button"
                  role="gridcell"
                  aria-label={`${FILES[col]}${RANKS[row]} — ${pieceLabel}`}
                  onPointerDown={(e) => handlePointerDown(e, sq, piece)}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerCancel}
                  className="relative w-full h-full flex items-center justify-center square-bevel focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-inset transition-[filter] duration-150"
                  style={{
                    backgroundColor: bg,
                    cursor:
                      interactive && (legalTarget || (piece && canPickPiece(piece)))
                        ? 'pointer'
                        : 'default',
                  }}
                >
                  {/* Selected square breathing golden outline */}
                  {isSelected && (
                    <span className="absolute inset-0 pointer-events-none z-[2] animate-selected-glow" />
                  )}

                  {/* Check / Checkmate pulsing radial glow */}
                  {isCheckSq && (
                    <span
                      className={`absolute inset-0 pointer-events-none ${
                        isCheckmate ? 'animate-checkmate-glow' : 'animate-check-pulse'
                      }`}
                      style={{
                        background: isCheckmate
                          ? 'radial-gradient(circle, rgba(239,68,68,0.95) 0%, rgba(185,28,28,0.72) 56%, rgba(127,29,29,0.2) 86%)'
                          : 'radial-gradient(circle, rgba(220,38,38,0.9) 0%, rgba(185,28,28,0.5) 55%, rgba(127,29,29,0) 82%)',
                      }}
                    />
                  )}

                  {/* Castle golden sheen on both king & rook squares */}
                  {lastMoveCastle &&
                    moveKey > 0 &&
                    (isLast ||
                      (castleRookSquares &&
                        (squaresEqual(castleRookSquares.from, sq) ||
                          squaresEqual(castleRookSquares.to, sq)))) && (
                      <span
                        key={`castle-${moveKey}-${row}-${col}`}
                        className="absolute inset-0 pointer-events-none animate-castle-sweep"
                        style={{
                          background:
                            'radial-gradient(circle, rgba(250,204,21,0.48) 0%, rgba(201,155,66,0.16) 60%, transparent 90%)',
                        }}
                      />
                    )}

                  {/* Non-capture tactile landing dust ripple */}
                  {isLastTo && !lastMoveCapture && moveKey > 0 && (
                    <span
                      key={`land-${moveKey}`}
                      className="absolute inset-0 pointer-events-none flex items-center justify-center z-[4]"
                    >
                      <span
                        className={`rounded-full border-[#FFF6DF]/70 animate-land-ripple ${
                          lastMovePieceType === 'q' || lastMovePieceType === 'r'
                            ? 'w-[78%] h-[78%]'
                            : lastMovePieceType === 'p'
                              ? 'w-[54%] h-[54%]'
                              : 'w-[66%] h-[66%]'
                        }`}
                      />
                    </span>
                  )}

                  {/* Capture impact flash, double shockwave, dust puff & tiered radial sparks */}
                  {isLastTo && lastMoveCapture && moveKey > 0 && (
                    <span
                      key={`cap-${moveKey}`}
                      className="absolute inset-0 pointer-events-none flex items-center justify-center overflow-visible z-10"
                    >
                      <span className="absolute inset-0 bg-[#FFF6DF]/70 animate-capture-flash" />
                      <span
                        className="absolute inset-[-12%] rounded-full animate-capture-dust"
                        style={{
                          background:
                            lastMoveCapturedType === 'q'
                              ? 'radial-gradient(circle, rgba(253,224,71,0.55) 0%, rgba(245,158,11,0.22) 55%, transparent 78%)'
                              : 'radial-gradient(circle, rgba(255,244,214,0.45) 0%, rgba(226,184,99,0.16) 55%, transparent 78%)',
                        }}
                      />
                      <span
                        className={`rounded-full border-[#F7E9C8]/95 animate-capture-ring ${
                          lastMoveCapturedType === 'q' ? 'w-[86%] h-[86%]' : 'w-[74%] h-[74%]'
                        }`}
                      />
                      {lastMoveCapturedType && lastMoveCapturedType !== 'p' && (
                        <span className="absolute w-[80%] h-[80%] rounded-full border-[#FDE68A]/80 animate-capture-ring-outer" />
                      )}
                      {captureSparks.map((sp, i) => (
                        <span
                          key={i}
                          className="absolute top-1/2 left-1/2 rounded-full animate-capture-spark"
                          style={
                            {
                              width: sp.size,
                              height: sp.size,
                              backgroundColor: sp.color,
                              '--tx': `${sp.tx}px`,
                              '--ty': `${sp.ty}px`,
                              '--delay': sp.delay,
                              '--dur': sp.dur,
                            } as React.CSSProperties
                          }
                        />
                      ))}
                    </span>
                  )}

                  {/* Promotion golden crown burst + orbiting sparkles */}
                  {isLastTo && lastMovePromotion && moveKey > 0 && (
                    <span
                      key={`promo-${moveKey}`}
                      className="absolute inset-0 pointer-events-none flex items-center justify-center overflow-visible z-10"
                    >
                      <span className="w-[84%] h-[84%] rounded-[10px] border-2 border-[#FDE68A] animate-promo-burst" />
                      {[
                        { tx: -30, ty: -34, d: '0.02s', s: 12 },
                        { tx: 32, ty: -28, d: '0.08s', s: 13 },
                        { tx: 38, ty: 10, d: '0.14s', s: 10 },
                        { tx: -34, ty: 16, d: '0.1s', s: 11 },
                        { tx: 0, ty: -42, d: '0.16s', s: 12 },
                        { tx: 6, ty: 34, d: '0.2s', s: 10 },
                      ].map((sp, i) => (
                        <svg
                          key={i}
                          viewBox="0 0 24 24"
                          className="absolute top-1/2 left-1/2 animate-sparkle-float"
                          style={
                            {
                              width: sp.s,
                              height: sp.s,
                              '--tx': `${sp.tx}px`,
                              '--ty': `${sp.ty}px`,
                              '--delay': sp.d,
                            } as React.CSSProperties
                          }
                        >
                          <path
                            d="M12 1 L14.8 9.2 L23 12 L14.8 14.8 L12 23 L9.2 14.8 L1 12 L9.2 9.2 Z"
                            fill={i % 2 === 0 ? '#FDE68A' : '#FFF8DC'}
                          />
                        </svg>
                      ))}
                    </span>
                  )}

                  {/* Right-click tactical ring annotation */}
                  {userRings
                    .filter((r) => squaresEqual(r.square, sq))
                    .map((r) => (
                      <span
                        key={`ring-${r.key}`}
                        className="absolute inset-[5%] rounded-full pointer-events-none z-10"
                        style={{
                          border: `4px solid ${r.color}`,
                          boxShadow: `0 0 8px ${r.color}55`,
                        }}
                      />
                    ))}

                  {/* Hover ring during drag */}
                  {isDragHover && (
                    <span className="absolute inset-0 pointer-events-none ring-4 ring-inset ring-amber-300/80 bg-amber-200/20" />
                  )}

                  {/* Coordinates */}
                  {showRank && (
                    <span
                      className="absolute top-[2px] left-[4px] text-[10px] font-semibold font-mono leading-none pointer-events-none opacity-85"
                      style={{ color: coordColor }}
                    >
                      {RANKS[row]}
                    </span>
                  )}
                  {showFile && (
                    <span
                      className="absolute bottom-[2px] right-[4px] text-[10px] font-semibold font-mono leading-none pointer-events-none opacity-85"
                      style={{ color: coordColor }}
                    >
                      {FILES[col]}
                    </span>
                  )}

                  {/* Legal empty square indicator with distance-staggered pop-in */}
                  {legalTarget && !isCaptureTarget && selectedSquare && (
                    <span
                      key={`dot-${selectedSquare.row}-${selectedSquare.col}-${row}-${col}`}
                      className="w-[27%] h-[27%] rounded-full bg-black/26 pointer-events-none animate-legal-dot"
                      style={
                        {
                          '--delay': `${Math.min(0.12, (Math.abs(row - selectedSquare.row) + Math.abs(col - selectedSquare.col)) * 0.015)}s`,
                        } as React.CSSProperties
                      }
                    />
                  )}

                  {/* Legal capture square ring with subtle threat pulse */}
                  {legalTarget && isCaptureTarget && (
                    <span className="absolute inset-[6%] rounded-full border-[5px] border-black/28 pointer-events-none animate-capture-target" />
                  )}

                  {/* Chess piece */}
                  {piece && (
                    <div
                      key={isLastTo ? `moved-${moveKey}` : `${row}-${col}`}
                      style={slideStyle}
                      className={`w-[86%] h-[86%] flex items-center justify-center transition-transform duration-150 ${
                        isDragOrigin
                          ? 'opacity-20 scale-95'
                          : isSelected
                            ? 'scale-[1.07] drop-shadow-[0_6px_8px_rgba(0,0,0,0.34)]'
                            : interactive && canPickPiece(piece)
                              ? 'hover:scale-[1.055] hover:drop-shadow-[0_4px_6px_rgba(0,0,0,0.28)]'
                              : 'opacity-100'
                      } ${
                        isLastTo && !drag?.moved
                          ? lastMovePieceType === 'n'
                            ? 'animate-knight-hop'
                            : 'animate-piece-slide'
                          : ''
                      } ${isCheckSq && isCheckmate ? 'animate-king-fall' : ''}`}
                    >
                      <ChessPiece
                        type={piece.type}
                        color={piece.color}
                        pieceStyle={pieceStyle}
                        className="w-full h-full"
                      />
                    </div>
                  )}
                </button>
              );
            })
          )}

        {/* Fading directional motion trail for the latest move & castling golden streak */}
        {lastMove && moveKey > 0 && (
          <svg
            key={`trail-${moveKey}`}
            viewBox="0 0 100 100"
            className="absolute inset-0 w-full h-full pointer-events-none z-[6]"
            aria-hidden="true"
          >
            <defs>
              <linearGradient
                id={`move-trail-grad-${moveKey}`}
                x1={getVisualCenter(lastMove.from).x}
                y1={getVisualCenter(lastMove.from).y}
                x2={getVisualCenter(lastMove.to).x}
                y2={getVisualCenter(lastMove.to).y}
                gradientUnits="userSpaceOnUse"
              >
                <stop
                  offset="0%"
                  stopColor={lastMoveCapture ? '#FDE68A' : '#FFF8E6'}
                  stopOpacity="0"
                />
                <stop
                  offset="100%"
                  stopColor={lastMoveCapture ? '#F59E0B' : '#F6E8C2'}
                  stopOpacity={lastMoveCapture ? '0.68' : '0.46'}
                />
              </linearGradient>
            </defs>
            {(() => {
              const a = getVisualCenter(lastMove.from);
              const b = getVisualCenter(lastMove.to);
              return (
                <g className="animate-move-trail">
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={`url(#move-trail-grad-${moveKey})`}
                    strokeWidth={lastMoveCapture ? '4.2' : '3.0'}
                    strokeLinecap="round"
                  />
                  <circle
                    cx={a.x}
                    cy={a.y}
                    r="1.8"
                    fill={lastMoveCapture ? 'rgba(253,224,71,0.55)' : 'rgba(255,248,230,0.4)'}
                  />
                </g>
              );
            })()}
            {castleRookSquares &&
              (() => {
                const rf = getVisualCenter(castleRookSquares.from);
                const rt = getVisualCenter(castleRookSquares.to);
                return (
                  <g className="animate-castle-streak">
                    <line
                      x1={rf.x}
                      y1={rf.y}
                      x2={rt.x}
                      y2={rt.y}
                      stroke="rgba(250, 204, 21, 0.34)"
                      strokeWidth="4.6"
                      strokeLinecap="round"
                    />
                    <line
                      x1={rf.x}
                      y1={rf.y}
                      x2={rt.x}
                      y2={rt.y}
                      stroke="rgba(253, 224, 71, 0.92)"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                    />
                  </g>
                );
              })()}
          </svg>
        )}

        {/* Checkmate dramatic dark spotlight overlay + expanding shockwave rings */}
        {isCheckmate && kingInCheckSq && (
          <>
            <div
              className="pointer-events-none absolute inset-0 z-[5] transition-opacity duration-500"
              style={{
                background: (() => {
                  const c = getVisualCenter(kingInCheckSq);
                  return `radial-gradient(circle at ${c.x}% ${c.y}%, transparent 10%, rgba(16,12,9,0.28) 38%, rgba(10,8,6,0.52) 100%)`;
                })(),
              }}
              aria-hidden="true"
            />
            {(() => {
              const c = getVisualCenter(kingInCheckSq);
              return (
                <div
                  key={`mate-wave-${moveKey}`}
                  className="pointer-events-none absolute inset-0 overflow-hidden z-[6]"
                  aria-hidden="true"
                >
                  <span
                    className="absolute w-[18%] h-[18%] rounded-full border-2 border-[#EF4444]/90 animate-checkmate-shockwave"
                    style={{
                      left: `${c.x}%`,
                      top: `${c.y}%`,
                    }}
                  />
                  <span
                    className="absolute w-[16%] h-[16%] rounded-full border-2 border-[#FDE68A]/85 animate-checkmate-shockwave"
                    style={
                      {
                        left: `${c.x}%`,
                        top: `${c.y}%`,
                        '--delay': '0.16s',
                      } as React.CSSProperties
                    }
                  />
                </div>
              );
            })()}
          </>
        )}

        {/* Hint, Coach, Punish & User right-click tactical arrows overlay */}
        {(hintMove || coachArrow || punishArrow || userArrows.length > 0 || previewArrow) && (
          <svg
            viewBox="0 0 100 100"
            className="absolute inset-0 w-full h-full pointer-events-none z-10"
            aria-hidden="true"
          >
            <defs>
              <marker
                id="hint-arrowhead"
                markerWidth="4.2"
                markerHeight="4.2"
                refX="2.8"
                refY="2.1"
                orient="auto"
              >
                <path d="M0,0 L4.2,2.1 L0,4.2 Z" fill="rgba(229, 170, 52, 0.96)" />
              </marker>
              <marker
                id="coach-arrowhead"
                markerWidth="4.2"
                markerHeight="4.2"
                refX="2.8"
                refY="2.1"
                orient="auto"
              >
                <path d="M0,0 L4.2,2.1 L0,4.2 Z" fill="rgba(134, 194, 78, 0.97)" />
              </marker>
              <marker
                id="punish-arrowhead"
                markerWidth="4.2"
                markerHeight="4.2"
                refX="2.8"
                refY="2.1"
                orient="auto"
              >
                <path d="M0,0 L4.2,2.1 L0,4.2 Z" fill="rgba(239, 68, 68, 0.98)" />
              </marker>
              {[...userArrows, ...(previewArrow ? [previewArrow] : [])].map((arr) => (
                <marker
                  key={`mk-${arr.key}`}
                  id={`user-arrow-${arr.key}`}
                  markerWidth="4"
                  markerHeight="4"
                  refX="2.6"
                  refY="2"
                  orient="auto"
                >
                  <path d="M0,0 L4,2 L0,4 Z" fill={arr.color} />
                </marker>
              ))}
            </defs>
            {hintMove &&
              (() => {
                const a = getVisualCenter(hintMove.from);
                const b = getVisualCenter(hintMove.to);
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const len = Math.hypot(dx, dy) || 1;
                const endX = b.x - (dx / len) * 2.8;
                const endY = b.y - (dy / len) * 2.8;
                return (
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={endX}
                    y2={endY}
                    className="animate-arrow-pulse"
                    stroke="rgba(229, 170, 52, 0.92)"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    markerEnd="url(#hint-arrowhead)"
                  />
                );
              })()}
            {coachArrow &&
              (() => {
                const a = getVisualCenter(coachArrow.from);
                const b = getVisualCenter(coachArrow.to);
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const len = Math.hypot(dx, dy) || 1;
                const endX = b.x - (dx / len) * 2.8;
                const endY = b.y - (dy / len) * 2.8;
                return (
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={endX}
                    y2={endY}
                    className="animate-arrow-pulse"
                    stroke="rgba(134, 194, 78, 0.95)"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    markerEnd="url(#coach-arrowhead)"
                  />
                );
              })()}
            {punishArrow &&
              (() => {
                const a = getVisualCenter(punishArrow.from);
                const b = getVisualCenter(punishArrow.to);
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const len = Math.hypot(dx, dy) || 1;
                const endX = b.x - (dx / len) * 2.8;
                const endY = b.y - (dy / len) * 2.8;
                return (
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={endX}
                    y2={endY}
                    className="animate-arrow-pulse"
                    stroke="rgba(239, 68, 68, 0.96)"
                    strokeWidth="2.7"
                    strokeLinecap="round"
                    markerEnd="url(#punish-arrowhead)"
                  />
                );
              })()}
            {[...userArrows, ...(previewArrow ? [previewArrow] : [])].map((arr) => {
              const a = getVisualCenter(arr.from);
              const b = getVisualCenter(arr.to);
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const len = Math.hypot(dx, dy) || 1;
              const endX = b.x - (dx / len) * 2.8;
              const endY = b.y - (dy / len) * 2.8;
              return (
                <line
                  key={`line-${arr.key}`}
                  x1={a.x}
                  y1={a.y}
                  x2={endX}
                  y2={endY}
                  stroke={arr.color}
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  opacity={arr.key === 'preview' ? 0.65 : 0.92}
                  markerEnd={`url(#user-arrow-${arr.key})`}
                />
              );
            })}
          </svg>
        )}

        {/* Chess.com-style move classification badge + radiant square halo + brilliant sparkles */}
        {moveBadge &&
          (() => {
            const meta = CLASSIFICATION_META[moveBadge.classification];
            const vCol = flipped ? 7 - moveBadge.square.col : moveBadge.square.col;
            const vRow = flipped ? 7 - moveBadge.square.row : moveBadge.square.row;
            const leftPct = (vCol + 1) * 12.5;
            const topPct = vRow * 12.5;
            const showHalo =
              moveBadge.classification === 'brilliant' ||
              moveBadge.classification === 'gambit' ||
              moveBadge.classification === 'great' ||
              moveBadge.classification === 'blunder';
            const isBrilliant = moveBadge.classification === 'brilliant';
            return (
              <React.Fragment
                key={`badge-${moveKey}-${moveBadge.square.row}-${moveBadge.square.col}-${moveBadge.classification}`}
              >
                {showHalo && (
                  <div
                    className="pointer-events-none absolute z-10 rounded-full animate-square-halo"
                    style={{
                      left: `${vCol * 12.5}%`,
                      top: `${vRow * 12.5}%`,
                      width: '12.5%',
                      height: '12.5%',
                      background: `radial-gradient(circle, ${meta.bg}88 0%, ${meta.bg}22 55%, transparent 78%)`,
                    }}
                  />
                )}
                {isBrilliant && (
                  <div
                    className="pointer-events-none absolute z-20"
                    style={{
                      left: `${(vCol + 0.5) * 12.5}%`,
                      top: `${(vRow + 0.5) * 12.5}%`,
                    }}
                  >
                    {[
                      { tx: -34, ty: -32, d: '0.02s', s: 12 },
                      { tx: 36, ty: -26, d: '0.1s', s: 14 },
                      { tx: 38, ty: 24, d: '0.16s', s: 10 },
                      { tx: -32, ty: 28, d: '0.08s', s: 11 },
                      { tx: 0, ty: -42, d: '0.2s', s: 11 },
                    ].map((sp, i) => (
                      <svg
                        key={i}
                        viewBox="0 0 24 24"
                        className="absolute animate-sparkle-float"
                        style={
                          {
                            width: sp.s,
                            height: sp.s,
                            '--tx': `${sp.tx}px`,
                            '--ty': `${sp.ty}px`,
                            '--delay': sp.d,
                          } as React.CSSProperties
                        }
                      >
                        <path
                          d="M12 1 L14.8 9.2 L23 12 L14.8 14.8 L12 23 L9.2 14.8 L1 12 L9.2 9.2 Z"
                          fill={i % 2 === 0 ? '#5FF5EE' : '#FDE68A'}
                        />
                      </svg>
                    ))}
                  </div>
                )}
                <div
                  title={meta.label}
                  aria-label={meta.label}
                  className="pointer-events-none absolute z-20 w-[clamp(22px,3.8vw,32px)] h-[clamp(22px,3.8vw,32px)] rounded-full flex items-center justify-center font-extrabold text-[clamp(10px,1.55vw,13px)] leading-none ring-2 ring-[#181613]/95 animate-badge-pop"
                  style={{
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    backgroundColor: meta.bg,
                    color: meta.fg,
                    boxShadow: `0 3px 10px rgba(0,0,0,0.48)`,
                  }}
                >
                  {meta.symbol}
                </div>
              </React.Fragment>
            );
          })()}
      </div>

      {/* Dragged piece floating cursor — positioned via GPU translate3d ref */}
      {drag?.moved && (
        <div
          ref={dragGhostRef}
          className="fixed top-0 left-0 z-50 pointer-events-none will-change-transform"
          style={{
            width: boardRectRef.current
              ? boardRectRef.current.width / 7.2
              : boardRef.current
                ? boardRef.current.clientWidth / 7.2
                : 66,
            height: boardRectRef.current
              ? boardRectRef.current.width / 7.2
              : boardRef.current
                ? boardRef.current.clientWidth / 7.2
                : 66,
            transform: `translate3d(${drag.clientX}px, ${drag.clientY}px, 0) translate(-50%, -64%) scale(1.1) rotate(-2deg)`,
          }}
        >
          <span
            className="absolute inset-x-[12%] bottom-[-4%] h-[34%] rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(0, 0, 0, 0.42) 0%, transparent 72%)',
            }}
          />
          <span
            className="absolute inset-1 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(circle, rgba(253, 224, 71, 0.2) 0%, transparent 72%)',
            }}
          />
          <ChessPiece
            type={drag.piece.type}
            color={drag.piece.color}
            pieceStyle={pieceStyle}
            className="relative w-full h-full"
          />
        </div>
      )}
      </div>
    </div>
  );
}

export const ChessBoard = React.memo(ChessBoardBase, (prev, next) => {
  return (
    prev.board === next.board &&
    prev.turn === next.turn &&
    prev.inCheck === next.inCheck &&
    prev.flipped === next.flipped &&
    prev.theme === next.theme &&
    prev.pieceStyle === next.pieceStyle &&
    squaresEqual(prev.selectedSquare, next.selectedSquare) &&
    prev.legalMovesForSelected === next.legalMovesForSelected &&
    squaresEqual(prev.lastMove?.from ?? null, next.lastMove?.from ?? null) &&
    squaresEqual(prev.lastMove?.to ?? null, next.lastMove?.to ?? null) &&
    prev.lastMoveCapture === next.lastMoveCapture &&
    prev.lastMoveCapturedType === next.lastMoveCapturedType &&
    prev.lastMoveCastle === next.lastMoveCastle &&
    prev.lastMovePieceType === next.lastMovePieceType &&
    prev.lastMovePromotion === next.lastMovePromotion &&
    prev.isCheckmate === next.isCheckmate &&
    prev.moveKey === next.moveKey &&
    squaresEqual(prev.hintMove?.from ?? null, next.hintMove?.from ?? null) &&
    squaresEqual(prev.hintMove?.to ?? null, next.hintMove?.to ?? null) &&
    squaresEqual(prev.coachArrow?.from ?? null, next.coachArrow?.from ?? null) &&
    squaresEqual(prev.coachArrow?.to ?? null, next.coachArrow?.to ?? null) &&
    squaresEqual(prev.punishArrow?.from ?? null, next.punishArrow?.from ?? null) &&
    squaresEqual(prev.punishArrow?.to ?? null, next.punishArrow?.to ?? null) &&
    squaresEqual(prev.moveBadge?.square ?? null, next.moveBadge?.square ?? null) &&
    prev.moveBadge?.classification === next.moveBadge?.classification &&
    prev.evaluation === next.evaluation &&
    prev.showEvalBar === next.showEvalBar &&
    prev.interactive === next.interactive &&
    prev.canPickPiece === next.canPickPiece &&
    prev.onSquareClick === next.onSquareClick &&
    prev.onAttemptMove === next.onAttemptMove &&
    prev.onPiecePickup === next.onPiecePickup &&
    prev.onAnnotation === next.onAnnotation
  );
});
