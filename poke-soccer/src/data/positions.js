// 포지션
export const BENCH = ['ST', 'LW', 'CM', 'CM', 'CB', 'RB', 'GK'],
  NAMES = ['GK', 'RB', 'CB', 'LB', 'CDM', 'CM', 'CAM', 'RM', 'LM', 'RW', 'ST', 'LW'];

export const roleOf = (p) => (p === 'GK' ? 'GK' : /B$/.test(p) ? 'DF' : /M$/.test(p) ? 'MF' : 'FW');
