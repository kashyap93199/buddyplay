import { GameDetail } from '../components/GameDetail';

const rules = [
  'Get three of your marks in a row, column, or diagonal.',
  'X always goes first. Players take turns placing one mark.',
  'Choose an empty square. The round ends in a win or a draw.',
];

export function TicTacToeDetailPage() {
  return (
    <GameDetail
      gameId="tic-tac-toe"
      art="/art/card-tic-tac-toe.webp"
      kicker="Classic 3×3"
      title="Tic-Tac-Toe"
      intro="The classic game of Xs and Os. Play solo against Buddy or invite a friend into your room."
      rules={rules}
      modes={[
        {
          to: '/play/tic-tac-toe/solo',
          title: 'Single Player',
          description: 'Play against the computer. You are X.',
          badge: 'Solo',
          glyph: 'X',
          tone: 'tangerine',
        },
        {
          to: '/rooms',
          title: 'Multiplayer',
          description: 'Create a room or join with a buddy’s code.',
          badge: '2 players',
          glyph: 'O',
          tone: 'blue',
        },
      ]}
    />
  );
}
