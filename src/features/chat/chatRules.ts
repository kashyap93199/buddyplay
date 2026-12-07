// Pure chat rules shared by the UI. The database enforces the same limits.

export const MESSAGE_MAX_LENGTH = 300;
export const EDIT_WINDOW_MS = 15 * 60 * 1000;
export const RATE_LIMIT_MESSAGES = 5;
export const RATE_LIMIT_WINDOW_MS = 10 * 1000;

export type MessageValidation = { valid: true; value: string } | { valid: false; error: string };

export function validateMessageBody(input: string): MessageValidation {
  const value = input.trim();
  if (value.length === 0) {
    return { valid: false, error: 'Message cannot be empty.' };
  }
  if (Array.from(value).length > MESSAGE_MAX_LENGTH) {
    return { valid: false, error: `Message cannot be longer than ${MESSAGE_MAX_LENGTH} characters.` };
  }
  return { valid: true, value };
}

export function canEditMessage(createdAt: string, isMine: boolean, now: number): boolean {
  if (!isMine) return false;
  const created = Date.parse(createdAt);
  if (Number.isNaN(created)) return false;
  return now - created <= EDIT_WINDOW_MS;
}

export type TickState = 'sent' | 'delivered' | 'seen';

// Ticks only matter for messages I sent. Seen comes from the server, already filtered
// by both sides' receipt settings.
export function tickState(message: { deliveredAt: string | null; seenAt: string | null }): TickState {
  if (message.seenAt) return 'seen';
  if (message.deliveredAt) return 'delivered';
  return 'sent';
}
