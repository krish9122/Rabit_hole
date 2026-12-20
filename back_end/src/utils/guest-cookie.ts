
/**
 * Generates a unique cookie name for a guest's room session.
 * Each room gets an independent guest authentication cookie.
 */
export const getGuestCookieName = (roomId: string): string => {
  return `rh_guest_${roomId}`;
};
