import { AdminError, dayRows } from './contracts.mjs';

const cache = new Map();
const active = new Map();
const maxCached = 200;
const parsePoint = row => row.latitude !== null && row.longitude !== null ? [row.latitude,row.longitude] : null;

export function decodePolyline(text) {
  if (typeof text !== 'string' || text.length > 150000) throw new Error('Invalid geometry');
  let index = 0;
  const number = () => {
    let bits = 0, shift = 0, part;
    do {
      part = text.charCodeAt(index++) - 63;
      if (!(part >= 0 && part <= 63) || shift > 25) throw new Error('Invalid geometry');
      bits |= (part & 31) << shift;
      shift += 5;
    } while (part & 32);
    return bits & 1 ? ~(bits >> 1) : bits >> 1;
  };
  const points = [];
  let lat = 0, lon = 0;
  while (index < text.length) {
    lat += number(); lon += number();
    if (Math.abs(lat) > 9000000 || Math.abs(lon) > 18000000) throw new Error('Invalid coordinates');
    points.push([lat/100000,lon/100000]);
  }
  return points;
}

export function consecutiveLegs(rows) {
  return rows.slice(1).flatMap((row,index) => {
    const before = rows[index];
    const from = parsePoint(before), to = parsePoint(row);
    return from && to ? [{index,from,to}] : [];
  });
}

async function fetchLeg(from,to,key) {
  if (from.join(',') === to.join(',')) return {points:[from],meters:0,seconds:0};
  const id = from.join(',') + '>' + to.join(',');
  const cached = cache.get(id);
  if (cached && Date.now() - cached.at < 900000) return cached.value;
  if (active.has(id)) return active.get(id);
  if (active.size >= 8) return { error:'Dịch vụ đang bận. Hãy thử lại.' };
  const job = (async () => {
    const url = new URL('https://rsapi.goong.io/v2/direction');
    url.search = new URLSearchParams({origin:from.join(','),destination:to.join(','),vehicle:'car',alternatives:'false',api_key:key});
    try {
      const response = await fetch(url,{ signal:AbortSignal.timeout(6500),redirect:'error' });
      if (!response.ok) throw new Error('Provider not ready');
      const route = (await response.json()).routes?.[0];
      const points = decodePolyline(route?.overview_polyline?.points);
      if (points.length < 2) throw new Error('Missing route');
      const total = field => (route.legs || []).reduce((sum,leg) => {
        const value = leg[field]?.value;
        return Number.isFinite(value) && value >= 0 && sum !== null ? sum + value : null;
      },0);
      const value = { points,meters:total('distance'),seconds:total('duration') };
      if (cache.size >= maxCached) cache.delete(cache.keys().next().value);
      cache.set(id,{at:Date.now(),value});
      return value;
    } catch { return { error:'Chặng chưa có tuyến từ nhà cung cấp.' }; }
  })();
  active.set(id,job);
  try { return await job; } finally { active.delete(id); }
}

export async function routeForDay(trip,params) {
  const raw = params.get('day');
  const days = dayRows(trip.itinerary);
  if (!/^\d+$/.test(raw || '') || !days[Number(raw)]) throw new AdminError(400,'Ngày lịch trình không tồn tại.');
  const legs = consecutiveLegs(days[Number(raw)].activities);
  if (legs.length > 10) throw new AdminError(400,'Mỗi yêu cầu tối đa 10 chặng.');
  const key = process.env.ADMIN_GOONG_API_KEY;
  if (!key) return { ready:false, legs:[], reason:'Máy chủ chưa cấu hình dịch vụ định tuyến Goong.' };
  if (!legs.length) return { ready:true, legs:[], reason:'Cần hai hoạt động liên tiếp có vị trí để định tuyến.' };
  const results = [];
  for (let offset = 0; offset < legs.length; offset += 3) {
    const group = await Promise.all(legs.slice(offset,offset+3).map(async ({index,from,to}) =>
      ({ index,...await fetchLeg(from,to,key) })));
    results.push(...group);
  }
  return { ready:true, legs:results };
}
