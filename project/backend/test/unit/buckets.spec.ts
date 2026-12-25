import { scoreForPrediction, bucketForRuns } from '../../src/common/utils/buckets';

describe('prediction bucket scoring', () => {
  it('actual 4: 0-5=10, 6-10=3, 11+=0', () => {
    expect(scoreForPrediction(4, '0-5')).toBe(10);
    expect(scoreForPrediction(4, '6-10')).toBe(3);
    expect(scoreForPrediction(4, '11+')).toBe(0);
  });

  it('actual 8: 0-5=3, 6-10=10, 11+=3', () => {
    expect(scoreForPrediction(8, '0-5')).toBe(3);
    expect(scoreForPrediction(8, '6-10')).toBe(10);
    expect(scoreForPrediction(8, '11+')).toBe(3);
  });

  it('actual 14: 0-5=0, 6-10=3, 11+=10', () => {
    expect(scoreForPrediction(14, '0-5')).toBe(0);
    expect(scoreForPrediction(14, '6-10')).toBe(3);
    expect(scoreForPrediction(14, '11+')).toBe(10);
  });

  it('bucket boundaries: 5, 6, 10, 11', () => {
    expect(bucketForRuns(5)).toBe('0-5');
    expect(bucketForRuns(6)).toBe('6-10');
    expect(bucketForRuns(10)).toBe('6-10');
    expect(bucketForRuns(11)).toBe('11+');
  });
});
