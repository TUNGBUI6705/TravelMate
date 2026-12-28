import { describe, expect, it } from 'vitest';
import { dayRows, display, identifier, permissionFor, placeInput, totalsByCurrency } from './contracts.mjs';

describe('Android data contract', () => {
  it('accepts Android category tags and rejects unsupported or missing coordinates', () => {
    const place = { name:'Chùa Cầu', location:'Hội An', categoryTags:['CULTURE'], latitude:15.88, longitude:108.32 };
    expect(placeInput(place).categoryTags).toEqual(['CULTURE']);
    expect(() => placeInput({ ...place, latitude:null })).toThrow();
    expect(() => placeInput({ ...place, categoryTags:['culture'] })).toThrow();
  });
  it('scopes user projection to operating data', () => {
    const user = display.users({ fullName:'QA', isBlocked:true, email:'private', cccdNumber:'private' },'demo');
    expect(user).toMatchObject({ name:'QA', status:'blocked' });
    expect(user).not.toHaveProperty('cccdNumber');
    expect(user).not.toHaveProperty('email');
  });
  it('keeps fixed times and optional coordinates', () => {
    expect(dayRows([{ activities:[{ time:'11:30', timeFixed:true }] }])[0].activities[0])
      .toMatchObject({ time:'11:30', timeFixed:true, latitude:null });
  });
  it('keeps currencies separate and preserves decimals', () => {
    expect(totalsByCurrency([{ amount:10000, currency:'VND' },{ amount:7.5, currency:'USD' },{ amount:2.25, currency:'USD' }]))
      .toEqual([{ amount:10000, currency:'VND' },{ amount:9.75, currency:'USD' }]);
  });
  it('rejects non-document IDs and unknown role names', () => {
    expect(() => identifier('parent/child')).toThrow();
    expect(permissionFor('constructor')).toBeNull();
    expect(permissionFor('supportReadOnly')).not.toContain('writeTrips');
  });
});
