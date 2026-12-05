import type { GameId } from '../features/rooms/types';
import { GAME_META } from '../features/matches/gameMeta';
import { GameDetail, type DetailMode, type DetailTone } from '../components/GameDetail';

type DetailConfig = {
  art: string;
  tone: DetailTone;
  glyph: string;
  size: string;
  intro: string;
  rules: readonly string[];
};

const CONFIG: Partial<Record<GameId, DetailConfig>> = {
  'memory-match': {
    art: '/art/card-memory-match.webp',
    tone: 'violet',
    glyph: '✦',
    size: '4 × 4 cards',
    intro: 'Flip two cards at a time. Find pairs before your buddy does. The player with the most pairs wins.',
    rules: [
      'Flip one card, then a second. Matching symbols stay face up and score you a pair.',
      'A match keeps your turn. A mismatch hides the cards and passes the turn.',
      'When every card is matched, the most pairs wins. Equal pairs is a draw.',
    ],
  },
  'dots-and-boxes': {
    art: '/art/card-dots-and-boxes.webp',
    tone: 'cyan',
    glyph: '•',
    size: '5 × 5 dots',
    intro: 'Draw lines between dots. Close a box and you claim it and play again. Most boxes wins.',
    rules: [
      'Take turns drawing one line between two neighbouring dots.',
      'Close a box with its fourth side to claim it. Closing a box keeps your turn.',
      'When all 16 boxes are claimed, the most boxes wins. Equal boxes is a draw.',
    ],
  },
  'stone-paper-scissors': {
    art: '/art/card-stone-paper-scissors.webp',
    tone: 'mint',
    glyph: '✊',
    size: 'Best of five',
    intro: 'Both players pick at the same time. First to three round wins takes the match.',
    rules: [
      'Stone beats scissors, scissors beats paper, paper beats stone.',
      'Picks stay hidden until both players have chosen.',
      'A tied round is played again and does not count. First to three round wins takes the match.',
    ],
  },
};

export function NewGameDetailPage({ gameId }: { gameId: GameId }) {
  const config = CONFIG[gameId];
  const meta = GAME_META[gameId];
  if (!config) return null;

  const modes: DetailMode[] = [
    {
      to: `/play/${gameId}/solo`,
      title: 'Play solo',
      description: 'Medium Buddy computer. Start right away.',
      badge: 'Solo',
      glyph: config.glyph,
      tone: config.tone,
    },
    {
      to: `/rooms?game=${gameId}`,
      title: 'Play with a buddy',
      description: 'Create a room and share the code.',
      badge: '2 players',
      glyph: '+',
      tone: 'blue',
    },
  ];

  return (
    <GameDetail
      gameId={gameId}
      art={config.art}
      kicker={config.size}
      title={meta.title}
      intro={config.intro}
      rules={config.rules}
      modes={modes}
    />
  );
}
