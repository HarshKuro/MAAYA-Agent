export interface SM2Input {
  easinessFactor: number;
  intervalDays: number;
  repetitions: number;
}

export interface SM2Output {
  easinessFactor: number;
  intervalDays: number;
  repetitions: number;
  dueDate: Date;
}

/**
 * Standard SuperMemo 2 (SM-2) Spaced Repetition Algorithm.
 *
 * Rating scale (q):
 * 5: perfect response
 * 4: correct response after a hesitation
 * 3: correct response recalled with serious difficulty
 * 2: incorrect response; where the correct one seemed easy to recall
 * 1: incorrect response; the correct one remembered
 * 0: complete blackout
 */
export function calculateSM2(
  current: SM2Input,
  rating: number,
  now: Date = new Date()
): SM2Output {
  // Clamp rating between 0 and 5
  const q = Math.max(0, Math.min(5, Math.round(rating)));

  // Calculate new easiness factor:
  // EF' = EF + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))
  let ef = current.easinessFactor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
  if (ef < 1.3) {
    ef = 1.3;
  }
  // Round to 3 decimal places
  ef = Math.round(ef * 1000) / 1000;

  let repetitions: number;
  let intervalDays: number;

  if (q < 3) {
    // If recall failed, reset repetition count and set 1 day interval
    repetitions = 0;
    intervalDays = 1;
  } else {
    // If recall succeeded:
    repetitions = current.repetitions + 1;
    if (repetitions === 1) {
      intervalDays = 1;
    } else if (repetitions === 2) {
      intervalDays = 6;
    } else {
      intervalDays = Math.max(1, Math.round(current.intervalDays * ef));
    }
  }

  const dueDate = new Date(now.getTime() + intervalDays * 24 * 60 * 60 * 1000);

  return {
    easinessFactor: ef,
    intervalDays,
    repetitions,
    dueDate,
  };
}
