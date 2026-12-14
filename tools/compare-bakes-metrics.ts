export interface FieldComparison {
  correlation: number;
  psnr: number;
  rmsA: number;
  rmsB: number;
  rmse: number;
}

/** How closely two equal-length fields agree, `a` taken as the reference. */
export const compareFields = (
  a: Float32Array,
  b: Float32Array
): FieldComparison => {
  if (a.length !== b.length || a.length === 0) {
    throw new Error(`fields differ in size: ${a.length} and ${b.length}`);
  }
  const n = a.length;
  let meanA = 0;
  let meanB = 0;
  for (let i = 0; i < n; i += 1) {
    meanA += (a[i] ?? 0) / n;
    meanB += (b[i] ?? 0) / n;
  }
  let covariance = 0;
  let varianceA = 0;
  let varianceB = 0;
  let squares = 0;
  let peak = 0;
  let energyA = 0;
  let energyB = 0;
  for (let i = 0; i < n; i += 1) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    covariance += (x - meanA) * (y - meanB);
    varianceA += (x - meanA) ** 2;
    varianceB += (y - meanB) ** 2;
    squares += (x - y) ** 2;
    energyA += x * x;
    energyB += y * y;
    peak = Math.max(peak, Math.abs(x));
  }
  const rmse = Math.sqrt(squares / n);
  return {
    correlation: covariance / Math.sqrt(varianceA * varianceB || 1),
    psnr: 20 * Math.log10(peak / Math.max(rmse, Number.EPSILON)),
    rmsA: Math.sqrt(energyA / n),
    rmsB: Math.sqrt(energyB / n),
    rmse,
  };
};
