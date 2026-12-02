export const DISPLAY_NAME_MAX_LENGTH = 20;

export type DisplayNameValidation =
  | { valid: true; value: string }
  | { valid: false; error: string };

export function validateDisplayName(input: string): DisplayNameValidation {
  const value = input.trim();

  if (!value) {
    return { valid: false, error: 'Enter a display name to keep playing.' };
  }

  if (Array.from(value).length > DISPLAY_NAME_MAX_LENGTH) {
    return {
      valid: false,
      error: `Keep your display name to ${DISPLAY_NAME_MAX_LENGTH} characters or fewer.`,
    };
  }

  if (/\p{Cc}/u.test(value)) {
    return {
      valid: false,
      error: 'Your display name contains a character we cannot use.',
    };
  }

  return { valid: true, value };
}
