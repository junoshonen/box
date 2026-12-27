// 포메이션 자리
// Formations. u = 0..1 from own goal toward the opponent goal, v = 0..1 across the pitch (0 = near touchline).
// p: position name. Slot 0 is always the goalkeeper.
const GK = { p: 'GK', r: 'GK', u: 0.045, v: 0.5 };

const D4 = [
  { p: 'RB', r: 'DF', u: 0.21, v: 0.13 },
  { p: 'CB', r: 'DF', u: 0.17, v: 0.37 },
  { p: 'CB', r: 'DF', u: 0.17, v: 0.63 },
  { p: 'LB', r: 'DF', u: 0.21, v: 0.87 },
];

export const FORMATIONS = {
  '4-4-2': [
    GK,
    ...D4,
    { p: 'RM', r: 'MF', u: 0.43, v: 0.13 },
    { p: 'CM', r: 'MF', u: 0.4, v: 0.38 },
    { p: 'CM', r: 'MF', u: 0.4, v: 0.62 },
    { p: 'LM', r: 'MF', u: 0.43, v: 0.87 },
    { p: 'ST', r: 'FW', u: 0.63, v: 0.38 },
    { p: 'ST', r: 'FW', u: 0.63, v: 0.62 },
  ],
  '4-3-3': [
    GK,
    ...D4,
    { p: 'CM', r: 'MF', u: 0.39, v: 0.27 },
    { p: 'CM', r: 'MF', u: 0.36, v: 0.5 },
    { p: 'CM', r: 'MF', u: 0.39, v: 0.73 },
    { p: 'RW', r: 'FW', u: 0.62, v: 0.15 },
    { p: 'ST', r: 'FW', u: 0.66, v: 0.5 },
    { p: 'LW', r: 'FW', u: 0.62, v: 0.85 },
  ],
  '4-2-3-1': [
    GK,
    ...D4,
    { p: 'CDM', r: 'MF', u: 0.33, v: 0.38 },
    { p: 'CDM', r: 'MF', u: 0.33, v: 0.62 },
    { p: 'RM', r: 'MF', u: 0.51, v: 0.15 },
    { p: 'CAM', r: 'MF', u: 0.5, v: 0.5 },
    { p: 'LM', r: 'MF', u: 0.51, v: 0.85 },
    { p: 'ST', r: 'FW', u: 0.66, v: 0.5 },
  ],
  '3-5-2': [
    GK,
    { p: 'CB', r: 'DF', u: 0.19, v: 0.26 },
    { p: 'CB', r: 'DF', u: 0.16, v: 0.5 },
    { p: 'CB', r: 'DF', u: 0.19, v: 0.74 },
    { p: 'RM', r: 'MF', u: 0.43, v: 0.09 },
    { p: 'CM', r: 'MF', u: 0.39, v: 0.32 },
    { p: 'CDM', r: 'MF', u: 0.36, v: 0.5 },
    { p: 'CM', r: 'MF', u: 0.39, v: 0.68 },
    { p: 'LM', r: 'MF', u: 0.43, v: 0.91 },
    { p: 'ST', r: 'FW', u: 0.63, v: 0.38 },
    { p: 'ST', r: 'FW', u: 0.63, v: 0.62 },
  ],
  '5-3-2': [
    GK,
    { p: 'RB', r: 'DF', u: 0.23, v: 0.08 },
    { p: 'CB', r: 'DF', u: 0.18, v: 0.29 },
    { p: 'CB', r: 'DF', u: 0.16, v: 0.5 },
    { p: 'CB', r: 'DF', u: 0.18, v: 0.71 },
    { p: 'LB', r: 'DF', u: 0.23, v: 0.92 },
    { p: 'CM', r: 'MF', u: 0.4, v: 0.27 },
    { p: 'CM', r: 'MF', u: 0.38, v: 0.5 },
    { p: 'CM', r: 'MF', u: 0.4, v: 0.73 },
    { p: 'ST', r: 'FW', u: 0.63, v: 0.38 },
    { p: 'ST', r: 'FW', u: 0.63, v: 0.62 },
  ],
};
