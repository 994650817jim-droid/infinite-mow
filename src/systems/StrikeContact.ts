// Impact point on the rendered body in world pixels; direction follows the attacking weapon.
export interface StrikeContact {
  kind: 'spear' | 'swordsman' | 'archer';
  x: number;
  y: number;
  dx: number;
  dy: number;
  /** Defined for arrows crossing a deployed shield bearer. False means the arrow found the body. */
  shielded?: boolean;
}
