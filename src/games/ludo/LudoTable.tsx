import type { ReactNode } from 'react';
import type { Color } from './engine';
import './ludo.css';

type Props = {
  header: ReactNode;
  // One card per colour. Missing colours show nothing.
  seats: Partial<Record<Color, ReactNode>>;
  board: ReactNode;
  controls: ReactNode;
  // Full-screen overlay for results or confirmations. Fixed, so it never needs scrolling.
  overlay?: ReactNode;
};

// Layout only. Red top-left, green top-right, blue bottom-left, yellow bottom-right on every screen size.
export function LudoTable({ header, seats, board, controls, overlay }: Props) {
  return (
    <div className="ludo-screen pd-ludo pd-game pd-game--ludo">
      <div className="ludo-header">{header}</div>
      <div className="ludo-table">
        <div className="ludo-slot ludo-area-red">{seats.red}</div>
        <div className="ludo-slot ludo-area-green">{seats.green}</div>
        <div className="ludo-board-frame ludo-area-board">{board}</div>
        <div className="ludo-slot ludo-area-blue">{seats.blue}</div>
        <div className="ludo-slot ludo-area-yellow">{seats.yellow}</div>
        <div className="ludo-controls ludo-area-controls">{controls}</div>
      </div>
      {overlay}
    </div>
  );
}
