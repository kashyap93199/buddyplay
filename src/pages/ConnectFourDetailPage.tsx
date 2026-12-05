import { GameDetail } from '../components/GameDetail';

const rules = [
  'Take turns dropping a disc into any column that still has space.',
  'Discs fall to the lowest empty slot in that column.',
  'Line up four of your discs in a row, column, or diagonal to win.',
];

export function ConnectFourDetailPage() {
  return (
    <GameDetail
      gameId="connect-four"
      art="/art/card-connect-four.webp"
      kicker="7 × 6 board"
      title="Connect Four"
      intro="Drop discs, block your buddy, and line up four first. Play solo against Buddy or invite a friend into your room."
      rules={rules}
      modes={[
        {
          to: '/play/connect-four/solo',
          title: 'Single Player',
          description: 'Play against Buddy at medium difficulty. You are red and go first.',
          badge: 'Solo',
          glyph: 'R',
          tone: 'tangerine',
        },
        {
          to: '/rooms?game=connect-four',
          title: 'Multiplayer',
          description: 'Create a room or join with a buddy’s code.',
          badge: '2 players',
          glyph: 'Y',
          tone: 'blue',
        },
      ]}
    />
  );
}
