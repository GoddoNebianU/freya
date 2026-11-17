declare module 'd3-force-3d' {
  type Radius = number | ((node: unknown) => number);

  export interface Force {
    (alpha: number): void;
    strength(value: number): Force;
    [key: string]: unknown;
  }

  export interface CollideForce extends Force {
    radius(value: Radius): CollideForce;
    iterations(value: number): CollideForce;
  }

  export function forceCollide(radius?: Radius): CollideForce;
  export function forceX(x?: number): Force;
  export function forceY(y?: number): Force;
  export function forceZ(z?: number): Force;
}
