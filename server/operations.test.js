import { describe, expect, it, vi } from 'vitest';
import { aggregateReport, reportFilters } from './reports.mjs';
import { consecutiveLegs, decodePolyline } from './routes.mjs';
import { display, placeInput } from './contracts.mjs';
import { tripPhoto } from './media.mjs';

describe('operating reports', () => {
  it('uses the Vietnam calendar and excludes the next day at midnight', () => {
    const filter = reportFilters(new URLSearchParams({ from:'2026-12-28',to:'2026-12-28',currency:'VND' }));
    expect(filter.start).toBe(Date.UTC(2026,11,27,17));
    const data = { users:[],places:[],reviews:[],photos:[],stays:[],notices:[],
      trips:[{id:'demo',createdAt:filter.start,status:'upcoming'}], expenses:[
        {tripId:'demo',amount:15000,date:filter.start,currency:'VND'},
        {tripId:'demo',amount:9.5,date:filter.end-1,currency:'USD'},
        {tripId:'demo',amount:5000,date:filter.end,currency:'VND'},
        {tripId:'global',amount:8000,date:filter.start,currency:'VND'}
      ] };
    const report = aggregateReport(data,filter);
    expect(report.totals.amount).toBe(15000);
    expect(report.currencies).toEqual(['USD','VND']);
    expect(report.series.find(series => series.key === 'finance').points[0].value).toBe(15000);
  });
  it('rejects invalid and overly broad dates', () => {
    expect(() => reportFilters(new URLSearchParams({from:'2026-02-31'}))).toThrow();
    expect(() => reportFilters(new URLSearchParams({from:'2026-01-01',to:'2026-12-31'}))).toThrow();
  });
});

describe('media and maps', () => {
  it('filters photo states and excludes unsupported addresses', () => {
    expect(display.photos({state:'UPLOADING',url:'https://images.example/photo.jpg'},'one').image).toBe('');
    expect(display.photos({state:'READY',url:'https://images.example/photo.jpg'},'two').fullImage).toBe('https://images.example/photo.jpg');
    expect(() => placeInput({name:'Điểm đến',location:'Hội An',latitude:15,longitude:108,categoryTags:[],imageUrls:['file:///photo.jpg']})).toThrow();
  });
  it('does not connect across a missing position', () => {
    const points = [{latitude:15,longitude:108},{latitude:null,longitude:null},{latitude:16,longitude:108},{latitude:17,longitude:108}];
    expect(consecutiveLegs(points)).toEqual([{index:2,from:[16,108],to:[17,108]}]);
  });
  it('decodes a route and rejects broken coordinates', () => {
    expect(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([[38.5,-120.2],[40.7,-120.95],[43.252,-126.453]]);
    expect(() => decodePolyline('~')).toThrow();
  });
  it('signs only files owned by the scoped trip and ignores legacy public links in private mode', async () => {
    const storage = {origin:new URL('https://demo.supabase.co'),bucket:'private-photos',key:'test-value'};
    const request = vi.fn(async url => ({
      ok:true,
      json:async () => ({signedURL:url.pathname.replace('/storage/v1','') + '?token=test'})
    }));
    vi.stubGlobal('fetch',request);
    try {
      const row = await tripPhoto({state:'READY',url:'https://public.example/image.jpg',
        storagePath:'gallery/hoi-an/full.jpg',thumbnailPath:'gallery/other-trip/thumb.jpg'},'demo','hoi-an',storage);
      expect(request).toHaveBeenCalledTimes(1);
      expect(row.fullImage).toBe('https://demo.supabase.co/storage/v1/object/sign/private-photos/gallery/hoi-an/full.jpg?token=test');
      expect(row.image).toBe(row.fullImage);
    } finally { vi.unstubAllGlobals(); }
  });
});
