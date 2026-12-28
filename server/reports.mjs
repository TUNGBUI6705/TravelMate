import { AdminError, millis, placeStatus, safeImage } from './contracts.mjs';

const dayMs = 86400000;
const localOffset = 7 * 3600000;
const localDay = time => new Date(time + localOffset).toISOString().slice(0, 10);
const statuses = ['upcoming', 'ongoing', 'completed', 'cancelled', 'deleting'];
const point = (key, label, value, tone, filter = null) => ({ key, label, value, tone, filter });
const card = (key, title, kind, unit, points) => ({ key, title, kind, unit, points });
const orderedCounts = counts => [...counts].sort(([a, n], [b, m]) => m - n || a.localeCompare(b, 'vi'));
const dates = time => time >= 0 && time <= 8.63e15;
const add = (map, key, value = 1) => map.set(key, (map.get(key) || 0) + value);

function parseDay(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new AdminError(400, 'Ngày phải theo định dạng YYYY-MM-DD.');
  const value = Date.parse(text + 'T00:00:00+07:00');
  if (!dates(value) || localDay(value) !== text) throw new AdminError(400, 'Ngày báo cáo không hợp lệ.');
  return value;
}

export function reportFilters(params, now = Date.now()) {
  const to = params.get('to') || localDay(now);
  const end = parseDay(to) + dayMs;
  const from = params.get('from') || localDay(end - 30 * dayMs);
  const start = parseDay(from);
  if (end <= start || end - start > 92 * dayMs) throw new AdminError(400, 'Chọn kỳ từ 1 đến 92 ngày.');
  const province = (params.get('province') || '').trim().slice(0, 100);
  const currency = (params.get('currency') || '').trim().toUpperCase();
  const status = params.get('status') || '';
  if (currency && !/^[A-Z]{3}$/.test(currency)) throw new AdminError(400, 'Đơn vị tiền không hợp lệ.');
  if (status && !statuses.includes(status)) throw new AdminError(400, 'Trạng thái chuyến không hợp lệ.');
  return { from, to, start, end, province, currency, status };
}

export function aggregateReport(data, filter, updatedAt = Date.now()) {
  const tripsById = new Map(data.trips.map(row => [row.id, row]));
  const placesById = new Map(data.places.map(row => [row.id, row]));
  const region = row => row.destinationProvince || '';
  const inPeriod = input => {
    const value = millis(input);
    return value !== null && value >= filter.start && value < filter.end;
  };
  const localTrend = (rows, time, value = () => 1) => {
    const bins = new Map();
    const step = filter.end - filter.start > 31 * dayMs ? 7 : 1;
    for (let time = filter.start; time < filter.end; time += dayMs * step) bins.set(localDay(time),0);
    for (const row of rows) {
      const index = Math.floor((millis(time(row)) - filter.start) / (dayMs * step));
      add(bins, localDay(filter.start + index * dayMs * step), value(row));
    }
    return [...bins].map(([key, total]) => point(key, key.slice(5).split('-').reverse().join('/'), total, 'teal'));
  };
  const tripStatus = row => row.deleting ? 'deleting' : statuses.includes(row.status) ? row.status : 'unknown';
  const scope = row => (!filter.province || region(row) === filter.province) &&
    (!filter.status || tripStatus(row) === filter.status);
  const tripRows = data.trips.filter(row => scope(row) && inPeriod(row.createdAt));
  const expenseRows = data.expenses.filter(row => tripsById.has(row.tripId) && scope(tripsById.get(row.tripId)) &&
    inPeriod(row.date) && Number.isFinite(row.amount) && /^[A-Z]{3}$/.test(row.currency || ''));
  const currencies = [...new Set(expenseRows.map(row => row.currency))].sort();
  const currency = filter.currency || currencies[0] || '';
  const byCurrency = expenseRows.filter(row => row.currency === currency);
  const amount = byCurrency.reduce((sum,row) => sum + row.amount,0);
  const categorySpend = new Map();
  byCurrency.forEach(row => add(categorySpend, row.category || 'Chưa phân loại', row.amount));
  const placeRows = data.places.filter(row => !filter.province || row.province === filter.province);
  const reviews = data.reviews.filter(row => inPeriod(row.createdAt) &&
    (!filter.province || placesById.get(row.destinationId)?.province === filter.province));
  const users = data.users.filter(row => inPeriod(row.createdAt));
  const stays = data.stays.filter(row => tripsById.has(row.tripId) && scope(tripsById.get(row.tripId)) && inPeriod(row.createdAt));
  const photos = data.photos.filter(row => tripsById.has(row.tripId) && scope(tripsById.get(row.tripId)) && inPeriod(row.createdAt));
  const notices = data.notices.filter(row => inPeriod(row.timestamp));
  const labels = { upcoming:'Sắp khởi hành', ongoing:'Đang diễn ra', completed:'Đã kết thúc',
    cancelled:'Đã hủy', deleting:'Đang dọn', unknown:'Chưa rõ' };
  const tones = { upcoming:'amber', ongoing:'blue', completed:'green', cancelled:'gray', deleting:'red', unknown:'gray' };
  const reviewRating = (score) => reviews.filter(row => row.moderationStatus !== 'hidden' && row.rating === score).length;
  const placeImages = placeRows.filter(row => safeImage(row.coverImage) ||
    (Array.isArray(row.imageUrls) && row.imageUrls.some(safeImage))).length;
  const series = [
    card('trips-time','Chuyến được tạo theo thời gian','line','chuyến',localTrend(tripRows,row => row.createdAt)),
    card('trips-state','Trạng thái chuyến tạo trong kỳ','bar','chuyến',
      [...statuses,'unknown'].map(key => point(key,labels[key],tripRows.filter(row => tripStatus(row) === key).length,
        tones[key], key === 'unknown' ? null : { resource:'trips', status:key, from:filter.from, to:filter.to, province:filter.province }))),
    card('users','Hồ sơ tạo trong kỳ','line','hồ sơ',localTrend(users,row => row.createdAt)),
    card('places-images','Độ phủ ảnh danh mục · hiện tại','bar','điểm đến',[
      point('has-image','Có tham chiếu ảnh',placeImages,'teal',{ resource:'places', image:'present',province:filter.province }),
      point('missing-image','Thiếu tham chiếu ảnh',placeRows.length - placeImages,'amber',{ resource:'places', image:'missing',province:filter.province })
    ]),
    card('places-state','Xuất bản điểm đến · hiện tại','bar','điểm đến',[
      point('published','Đã xuất bản',placeRows.filter(row => placeStatus(row) === 'published').length,'green',{ resource:'places',status:'published',province:filter.province }),
      point('archived','Lưu trữ',placeRows.filter(row => placeStatus(row) === 'archived').length,'gray',{ resource:'places',status:'archived',province:filter.province })
    ]),
    card('places-region','Danh mục theo địa bàn · hiện tại','bar','điểm đến',
      orderedCounts(placeRows.reduce((counts,row) => {
        add(counts,row.province || 'Chưa xác định');
        return counts;
      },new Map())).map(([key,value]) => point(key,key,value,'blue',
        key === 'Chưa xác định' ? null : { resource:'places',province:key }))),
    card('review-scores','Phân bố điểm đánh giá hiển thị','bar','lượt',
      [1,2,3,4,5].map(score => point(String(score),score + ' sao',reviewRating(score),'violet'))),
    card('finance','Chi tiêu chuyến theo hạng mục','bar',currency || 'nguyên tệ',
      orderedCounts(categorySpend).map(([key,value]) => point(key,key,value,'blue'))),
    card('finance-time','Chi tiêu chuyến theo thời gian','line',currency || 'nguyên tệ',
      localTrend(byCurrency,row => row.date,row => row.amount)),
    card('stays','Phương án lưu trú theo trạng thái','bar','phương án',
      orderedCounts(stays.reduce((counts,row) => { add(counts,row.status || 'unknown'); return counts; },new Map()))
        .map(([key,value]) => point(key,({shortlist:'Đã lưu',booked:'Đánh dấu đã đặt',unknown:'Chưa rõ'})[key] || key,value,'teal'))),
    card('photos','Trạng thái ảnh tạo trong kỳ','bar','ảnh',['READY','UPLOADING','DELETE_PENDING']
      .map((key,index) => point(key,['Sẵn sàng','Đang tải','Chờ dọn'][index],
        photos.filter(row => (row.state || 'READY') === key).length,['green','amber','red'][index]))),
    card('notices','Hộp thư tạo trong kỳ','bar','mục',[
      point('read','Đã đọc',notices.filter(row => row.isRead === true).length,'green'),
      point('unread','Chưa đọc',notices.filter(row => row.isRead !== true).length,'amber')
    ])
  ];
  return { updatedAt, timeZone:'Asia/Ho_Chi_Minh', filter:{ ...filter,currency }, currencies,
    provinces:[...new Set(data.places.map(row => row.province).concat(data.trips.map(region)).filter(Boolean))].sort(),
    totals:{ trips:tripRows.length, places:placeRows.length, users:users.length, amount,
      reviews:reviews.length, photos:photos.length, stays:stays.length, notices:notices.length },
    omitted:{ usersMissingCreatedAt:data.users.filter(row => millis(row.createdAt) === null).length,
      tripsMissingCreatedAt:data.trips.filter(row => millis(row.createdAt) === null).length },
    series };
}

async function boundedRead(query) {
  const maximum = 5000;
  const snapshot = await query.limit(maximum + 1).get();
  if (snapshot.size > maximum) throw new AdminError(503,'Tập dữ liệu vượt giới hạn báo cáo trực tiếp. Cần nguồn tổng hợp trước khi tải.');
  return snapshot.docs;
}

async function profileTimes(auth,docs) {
  const rows = docs.map(doc => ({ id:doc.id, createdAt:doc.get('createdAt') }));
  const missing = rows.filter(row => millis(row.createdAt) === null).map(row => ({uid:row.id}));
  const byId = new Map(rows.map(row => [row.id,row]));
  const groups = [];
  for (let index = 0; index < missing.length; index += 100) groups.push(missing.slice(index,index+100));
  for (let index = 0; index < groups.length; index += 4) {
    await Promise.all(groups.slice(index,index+4).map(async group => {
      const result = await auth.getUsers(group);
      result.users.forEach(user => {
        const at = Date.parse(user.metadata.creationTime || '');
        if (Number.isFinite(at)) byId.get(user.uid).createdAt = at;
      });
    }));
  }
  return rows;
}

export async function loadReport(db, auth, params) {
  const filter = reportFilters(params);
  const asRow = doc => ({ ...doc.data(), id:doc.id });
  const [users, places, trips, expenses, stays, photos, reviews, notices] = await Promise.all([
    boundedRead(db.collection('users').select('createdAt')),
    boundedRead(db.collection('destinations').select('province','coverImage','imageUrls','catalogStatus')),
    boundedRead(db.collection('trips').select('createdAt','status','destinationId','destinationProvince','deleting')),
    boundedRead(db.collection('expenses').where('date','>=',filter.start).where('date','<',filter.end)
      .select('tripId','date','amount','currency','category')),
    boundedRead(db.collectionGroup('stays').where('createdAt','>=',filter.start).where('createdAt','<',filter.end)
      .select('createdAt','status')),
    boundedRead(db.collectionGroup('photos').where('createdAt','>=',filter.start).where('createdAt','<',filter.end)
      .select('createdAt','state')),
    boundedRead(db.collectionGroup('items').where('createdAt','>=',filter.start).where('createdAt','<',filter.end)
      .select('createdAt','rating','moderationStatus')),
    boundedRead(db.collectionGroup('items').where('timestamp','>=',filter.start).where('timestamp','<',filter.end)
      .select('timestamp','isRead'))
  ]);
  const root = doc => doc.ref.path.split('/')[0];
  const parentId = doc => doc.ref.parent.parent.id;
  return aggregateReport({
    users:await profileTimes(auth,users), places:places.map(asRow), trips:trips.map(asRow),expenses:expenses.map(asRow),
    stays:stays.filter(doc => root(doc) === 'trips').map(doc => ({...asRow(doc),tripId:parentId(doc)})),
    photos:photos.filter(doc => root(doc) === 'trips').map(doc => ({...asRow(doc),tripId:parentId(doc)})),
    reviews:reviews.filter(doc => root(doc) === 'reviews').map(doc => ({...asRow(doc),destinationId:parentId(doc)})),
    notices:notices.filter(doc => root(doc) === 'notifications').map(asRow)
  },filter);
}
