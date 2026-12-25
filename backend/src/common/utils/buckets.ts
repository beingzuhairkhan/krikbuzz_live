export const BUCKETS = ['0-5', '6-10', '11+'] as const;
export type Bucket = (typeof BUCKETS)[number];

export function isBucket(v: string): v is Bucket {
  return (BUCKETS as readonly string[]).includes(v);
}

export function bucketForRuns(runs: number): Bucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function bucketDistance(actual: Bucket, predicted: Bucket): number {
  if (actual === predicted) return 0;
  const adj: Record<Bucket, Bucket[]> = {
    '0-5': ['6-10'],
    '6-10': ['0-5', '11+'],
    '11+': ['6-10'],
  };
  return adj[actual].includes(predicted) ? 1 : 2;
}

export function scoreForPrediction(
  actualRuns: number,
  predicted: Bucket,
): number {
  const actualBucket = bucketForRuns(actualRuns);
  const d = bucketDistance(actualBucket, predicted);
  if (d === 0) return 10;
  if (d === 1) return 3;
  return 0;
}
