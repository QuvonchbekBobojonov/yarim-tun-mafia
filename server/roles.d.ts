import type { Role } from '../src/features/game/model';

export function dealRoles(count: number, pick: (max: number) => number): Role[];
export function winningTeam(players: { alive: boolean; role: Role }[]): 'town' | 'mafia' | null;
