import { health } from '../../server/deployed';

/** Is the coaching server there at all? No invite code needed — see server/deployed.ts. */
export const GET = health;
export const OPTIONS = health;
