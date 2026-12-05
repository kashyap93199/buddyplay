// Returns the previous value when the new one has the same content. A React state setter given this
// keeps the old object, so a poll that finds nothing new does not re-render the screen.
export function keepIfSame<T>(previous: T, next: T): T {
  if (previous === next) return previous;
  if (previous === null || next === null || previous === undefined || next === undefined) return next;
  return JSON.stringify(previous) === JSON.stringify(next) ? previous : next;
}
