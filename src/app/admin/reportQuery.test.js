import { describe, expect, it } from 'vitest';
import { ReportQueryBuilder } from './reportQuery';

describe('ReportQueryBuilder', () => {
  it('changes the period independently of the current query and keeps its filters', () => {
    const current = new URLSearchParams('from=2026-12-01&to=2026-12-10&currency=VND&status=upcoming');
    const builder = new ReportQueryBuilder(current).withPeriod('2026-12-22', '2026-12-28');
    const query = builder.build();

    expect(Object.fromEntries(query)).toEqual({
      from: '2026-12-22', to: '2026-12-28', currency: 'VND', status: 'upcoming'
    });
    expect(current.get('from')).toBe('2026-12-01');
    query.delete('currency');
    expect(builder.build().get('currency')).toBe('VND');
  });

  it('puts only selected optional filters in the submitted query', () => {
    const query = new ReportQueryBuilder().withPeriod('2026-12-01', '2026-12-28')
      .withFilters({ province: '', status: 'completed', currency: '' }).build();

    expect(query.toString()).toBe('from=2026-12-01&to=2026-12-28&status=completed');
  });
});
