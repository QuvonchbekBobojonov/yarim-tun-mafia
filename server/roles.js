export function dealRoles(count, pick) {
  const roles = ['mafia', 'detective', 'doctor'];
  if (count >= 8) roles.push('mafia');
  while (roles.length < count) roles.push('citizen');
  for (let i = roles.length - 1; i > 0; i -= 1) {
    const j = pick(i + 1);
    [roles[i], roles[j]] = [roles[j], roles[i]];
  }
  return roles;
}

export function winningTeam(players) {
  const alive = players.filter(player => player.alive);
  const mafia = alive.filter(player => player.role === 'mafia').length;
  if (!mafia) return 'town';
  return mafia >= alive.length - mafia ? 'mafia' : null;
}
