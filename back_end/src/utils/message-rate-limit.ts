// Store message counts separately for each room member.
const messageCounts = new Map<string, { count: number; resetAt: number }>();
 
// Maximum messages allowed within the time window.
const MESSAGE_LIMIT = 5;

// Time window: 10 seconds.
const WINDOW_MS = 10 * 1000;

export const checkMessageRateLimit = (memberId: string): boolean => {
  const now = Date.now();

  // Get the member's existing rate-limit record.
  const record = messageCounts.get(memberId);

  // Create a fresh counting window if none exists or the old one expired.
  if (!record || now >= record.resetAt) {
    messageCounts.set(memberId, {
      count: 1,
      resetAt: now + WINDOW_MS,
    });

    return true;
  }

  // Reject the message if the member has already reached the limit.
  if (record.count >= MESSAGE_LIMIT) {
    return false;
  }

  // Count the newly accepted message attempt.
  record.count += 1;

  return true;
};