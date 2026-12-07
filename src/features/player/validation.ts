import { SECURITY_QUESTIONS, type SecurityQuestionId } from './securityQuestions';

export const DISPLAY_NAME_MAX_LENGTH = 20;
export const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 72;
export const SECURITY_ANSWER_MIN_LENGTH = 2;
export const SECURITY_ANSWER_MAX_LENGTH = 60;

export type FieldValidation<T> = { valid: true; value: T } | { valid: false; error: string };

export function validateDisplayName(input: string): FieldValidation<string> {
  const value = input.trim();

  if (!value) {
    return { valid: false, error: 'Enter a display name.' };
  }

  if (Array.from(value).length > DISPLAY_NAME_MAX_LENGTH) {
    return {
      valid: false,
      error: `Display name cannot be longer than ${DISPLAY_NAME_MAX_LENGTH} characters.`,
    };
  }

  if (/\p{Cc}/u.test(value)) {
    return { valid: false, error: 'This character is not allowed in a display name.' };
  }

  return { valid: true, value };
}

// Usernames are stored and compared in lowercase, so "Ravi" and "ravi" are the same.
export function validateUsername(input: string): FieldValidation<string> {
  const value = input.trim().toLowerCase();
  if (!USERNAME_PATTERN.test(value)) {
    return {
      valid: false,
      error: 'Username must be 3 to 20 characters: letters, numbers and underscore (_) only.',
    };
  }
  return { valid: true, value };
}

export function validateEmail(input: string): FieldValidation<string> {
  const value = input.trim();
  if (value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return { valid: false, error: 'Enter a valid email address.' };
  }
  return { valid: true, value };
}

export function validatePassword(input: string): FieldValidation<string> {
  if (input.length < PASSWORD_MIN_LENGTH) {
    return { valid: false, error: `Password must be at least ${PASSWORD_MIN_LENGTH} characters.` };
  }
  if (input.length > PASSWORD_MAX_LENGTH) {
    return { valid: false, error: `Password cannot be longer than ${PASSWORD_MAX_LENGTH} characters.` };
  }
  return { valid: true, value: input };
}

export function validateSecurityQuestionId(input: number | string): FieldValidation<SecurityQuestionId> {
  const value = Number(input);
  const found = SECURITY_QUESTIONS.find((question) => question.id === value);
  if (!found) {
    return { valid: false, error: 'Choose a security question.' };
  }
  return { valid: true, value: found.id };
}

export function validateSecurityAnswer(input: string): FieldValidation<string> {
  const value = input.trim();
  if (value.length < SECURITY_ANSWER_MIN_LENGTH || value.length > SECURITY_ANSWER_MAX_LENGTH) {
    return {
      valid: false,
      error: `Answer must be ${SECURITY_ANSWER_MIN_LENGTH} to ${SECURITY_ANSWER_MAX_LENGTH} characters.`,
    };
  }
  return { valid: true, value };
}
