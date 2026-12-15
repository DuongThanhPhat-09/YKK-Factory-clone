/**
 * Beyond this distance from the camera, in metres, a group of machines is drawn with its simplified model: the same
 * silhouettes without the small parts. It comes back a little nearer, so that it does not flicker at the limit.
 */
export const FAR = 38;
const NEAR = 32;

/** Whether a group at `distance` is drawn simplified, given how it is drawn now. */
export const drawnFar = (distance: number, now: boolean): boolean => (now ? distance > NEAR : distance > FAR);
/** The same for a group that comes into view, and so has been drawn neither way lately. */
export const firstFar = (distance: number): boolean => distance > (NEAR + FAR) / 2;
