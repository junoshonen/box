// Formations. u = 0..1 from own goal toward the opponent goal, v = 0..1 across the pitch (0 = near touchline).
// Slot 0 is always the goalkeeper.
const GK = { r: 'GK', u: 0.045, v: 0.5 };
const D4 = [
  { r: 'DF', u: 0.21, v: 0.13 }, { r: 'DF', u: 0.17, v: 0.37 }, { r: 'DF', u: 0.17, v: 0.63 }, { r: 'DF', u: 0.21, v: 0.87 },
];

export const FORMATIONS = {
  '4-4-2': [GK, ...D4,
    { r: 'MF', u: 0.43, v: 0.13 }, { r: 'MF', u: 0.40, v: 0.38 }, { r: 'MF', u: 0.40, v: 0.62 }, { r: 'MF', u: 0.43, v: 0.87 },
    { r: 'FW', u: 0.63, v: 0.38 }, { r: 'FW', u: 0.63, v: 0.62 }],
  '4-3-3': [GK, ...D4,
    { r: 'MF', u: 0.39, v: 0.27 }, { r: 'MF', u: 0.36, v: 0.50 }, { r: 'MF', u: 0.39, v: 0.73 },
    { r: 'FW', u: 0.62, v: 0.15 }, { r: 'FW', u: 0.66, v: 0.50 }, { r: 'FW', u: 0.62, v: 0.85 }],
  '4-2-3-1': [GK, ...D4,
    { r: 'MF', u: 0.33, v: 0.38 }, { r: 'MF', u: 0.33, v: 0.62 },
    { r: 'MF', u: 0.51, v: 0.15 }, { r: 'MF', u: 0.50, v: 0.50 }, { r: 'MF', u: 0.51, v: 0.85 },
    { r: 'FW', u: 0.66, v: 0.50 }],
  '3-5-2': [GK,
    { r: 'DF', u: 0.19, v: 0.26 }, { r: 'DF', u: 0.16, v: 0.50 }, { r: 'DF', u: 0.19, v: 0.74 },
    { r: 'MF', u: 0.43, v: 0.09 }, { r: 'MF', u: 0.39, v: 0.32 }, { r: 'MF', u: 0.36, v: 0.50 }, { r: 'MF', u: 0.39, v: 0.68 }, { r: 'MF', u: 0.43, v: 0.91 },
    { r: 'FW', u: 0.63, v: 0.38 }, { r: 'FW', u: 0.63, v: 0.62 }],
  '5-3-2': [GK,
    { r: 'DF', u: 0.23, v: 0.08 }, { r: 'DF', u: 0.18, v: 0.29 }, { r: 'DF', u: 0.16, v: 0.50 }, { r: 'DF', u: 0.18, v: 0.71 }, { r: 'DF', u: 0.23, v: 0.92 },
    { r: 'MF', u: 0.40, v: 0.27 }, { r: 'MF', u: 0.38, v: 0.50 }, { r: 'MF', u: 0.40, v: 0.73 },
    { r: 'FW', u: 0.63, v: 0.38 }, { r: 'FW', u: 0.63, v: 0.62 }],
};
export const FORMATION_NAMES = Object.keys(FORMATIONS);
