// The 5 fixed security questions. Signup stores the id (1-5), not the text,
// so the wording can change here without touching stored data.
export const SECURITY_QUESTIONS = [
  { id: 1, text: 'What was the name of your first school?' },
  { id: 2, text: 'What was the name of your childhood friend?' },
  { id: 3, text: 'What was the name of your first pet?' },
  { id: 4, text: 'What is your favourite food?' },
  { id: 5, text: 'In which city were you born?' },
] as const;

export type SecurityQuestionId = (typeof SECURITY_QUESTIONS)[number]['id'];
