export class AdminError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const access = {
  systemAdmin: ['dashboard', 'reports', 'users', 'places', 'reviews', 'trips', 'stays', 'finance', 'media', 'notifications', 'operations', 'settings', 'audit', 'writeUsers', 'writePlaces', 'moderateReviews', 'writeSettings', 'writeTrips', 'writeFinance', 'sendNotifications'],
  contentModerator: ['places', 'reviews', 'writePlaces', 'moderateReviews'],
  supportReadOnly: ['users', 'trips', 'stays', 'finance', 'media', 'notifications'],
  analyst: ['dashboard', 'reports']
};

export const permissionFor = (role) => Object.hasOwn(access, role) ? access[role] : null;
export const assertAccess = (actor, right) => {
  if (!actor.rights.includes(right)) throw new AdminError(403, 'Bạn không có quyền thực hiện thao tác này.');
};

export function identifier(value) {
  if (typeof value !== 'string' || !value || value.length > 220 || /[/\\\x00-\x1F]/.test(value) || value === '.' || value === '..') {
    throw new AdminError(400, 'Mã bản ghi không hợp lệ.');
  }
  return value;
}

const allowedTags = new Set(['BEACH', 'CULTURE', 'NATURE', 'FOOD', 'PHOTOGRAPHY', 'BUDGET', 'ADVENTURE', 'SHOPPING', 'NIGHTLIFE', 'HISTORY', 'RELAXATION']);
const short = (x, n) => typeof x === 'string' ? x.trim().slice(0, n) : '';
const finite = (x) => typeof x === 'number' && Number.isFinite(x) ? x : null;
const strings = (x, max = 20) => Array.isArray(x) ? x.filter(v => typeof v === 'string').slice(0, max) : [];
export const millis = (x) => typeof x?.toMillis === 'function' ? x.toMillis() : finite(x);
const coordinate = (x, bound) => finite(x) !== null && Math.abs(x) <= bound;
const demoImages = new Set(['/travelmate-hoi-an.jpg']);
const demoMode = () => (process.env.ADMIN_PROJECT_ID || 'demo-travelmate').startsWith('demo-') &&
  Boolean(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST);
export const safeImage = (x) => {
  if (typeof x !== 'string') return '';
  if (demoMode() && demoImages.has(x)) return x;
  try { const url = new URL(x); return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash ? url.href : ''; }
  catch { return ''; }
};
const images = values => [...new Set(strings(values).map(safeImage).filter(Boolean))];
const point = (latitude, longitude) => coordinate(latitude, 90) && coordinate(longitude, 180) &&
  (latitude !== 0 || longitude !== 0) ? { latitude, longitude } : { latitude: null, longitude: null };
export const placeStatus = d => d.catalogStatus === 'archived' ? 'archived' : 'published';

export function placeInput(body) {
  const name = short(body.name, 160);
  const location = short(body.location, 240);
  if (!name || !location) throw new AdminError(400, 'Cần tên và địa chỉ điểm đến.');
  if (!coordinate(body.latitude, 90) || !coordinate(body.longitude, 180) ||
      (body.latitude === 0 && body.longitude === 0)) throw new AdminError(400, 'Tọa độ điểm đến không hợp lệ.');
  if (!Array.isArray(body.categoryTags) || body.categoryTags.length > allowedTags.size ||
      !body.categoryTags.every(v => allowedTags.has(v))) throw new AdminError(400, 'Danh mục phải khớp với Android.');
  const coverImage = safeImage(body.coverImage);
  if (body.coverImage && !coverImage) throw new AdminError(400, 'Ảnh bìa cần URL HTTPS công khai, không kèm tham số xác thực.');
  const imageUrls = body.imageUrls === undefined ? undefined : images(body.imageUrls);
  if (imageUrls && (!Array.isArray(body.imageUrls) || body.imageUrls.length > 20 ||
      body.imageUrls.some(url => !safeImage(url)))) throw new AdminError(400, 'Album chỉ nhận tối đa 20 địa chỉ ảnh hợp lệ.');
  if (body.catalogStatus !== undefined && !['published', 'archived'].includes(body.catalogStatus)) {
    throw new AdminError(400, 'Trạng thái xuất bản không hợp lệ.');
  }
  return { name, location, province: short(body.province, 100), country: short(body.country, 80),
    description: short(body.description, 4000), latitude: body.latitude, longitude: body.longitude,
    categoryTags: [...new Set(body.categoryTags)], coverImage,
    ...(imageUrls && { imageUrls }), ...(body.catalogStatus && { catalogStatus: body.catalogStatus }),
    ...(typeof body.isPromoted === 'boolean' && { isPromoted: body.isPromoted }) };
}

export const display = {
  users: (d, id) => ({ id, name: d.fullName || d.displayName || 'Chưa có tên', status: d.isBlocked === true ? 'blocked' : 'active',
    reason: d.blockedReason || '', image: safeImage(d.photoUrl), emailRequired: d.requiresEmailVerification === true }),
  places: (d, id) => ({ id, name: d.name || 'Chưa có tên', location: typeof d.location === 'string' ? d.location : '',
    province: d.province || '', country: d.country || '', description: d.description || '', ...point(d.latitude,d.longitude),
    status: placeStatus(d), isPromoted: d.isPromoted === true, categoryTags: strings(d.categoryTags),
    coverImage: safeImage(d.coverImage), image: safeImage(d.coverImage) || images(d.imageUrls)[0], imageUrls: images(d.imageUrls),
    rating: finite(d.rating), reviewCount: finite(d.reviewCount), version: millis(d.adminUpdatedAt) }),
  trips: (d, id) => ({ id, name: d.name || 'Chuyến chưa đặt tên', destination: d.destination || '', status: d.deleting ? 'deleting' : d.status,
    startDate: millis(d.startDate), endDate: millis(d.endDate), currency: d.currency || 'VND', budgetAmount: finite(d.budgetAmount),
    ...point(d.destinationLatitude,d.destinationLongitude), destinationId: d.destinationId || '', province:d.destinationProvince || '',
    image: safeImage(d.coverImageUrl), imageUrls: images(d.galleryUrls), description: d.description || '' }),
  reviews: (d, id) => ({ id, name: d.userName || 'Chưa có tên', destination: d.destinationName || '', rating: finite(d.rating),
    destinationId: d.destinationId || '', status: d.moderationStatus === 'hidden' ? 'hidden' : 'visible',
    comment: d.comment || '', date: millis(d.createdAt), image: images(d.imageUrls)[0], imageUrls: images(d.imageUrls) }),
  expenses: (d, id) => ({ id, name: d.description || d.category || 'Khoản chi', category: d.category || '', amount: finite(d.amount),
    currency: d.currency || '', date: millis(d.date), description: typeof d.description === 'string' ? d.description : '' }),
  photos: (d, id) => ({ id, name: d.caption || 'Ảnh chuyến đi', status: d.state || 'READY', date: millis(d.createdAt),
    image: !d.state || d.state === 'READY' ? safeImage(d.thumbnailUrl) || safeImage(d.url) : '',
    fullImage: !d.state || d.state === 'READY' ? safeImage(d.url) : '' }),
  stays: (d, id) => ({ id, name: d.placeName || 'Chưa có tên', location: d.address || '', status: d.status || '',
    price: finite(d.totalPrice), currency: d.currency || '', guests: finite(d.guests), rooms: finite(d.rooms),
    ...point(d.latitude,d.longitude), image: safeImage(d.imageUrl),
    startDate: millis(d.checkInAt), endDate: millis(d.checkOutAt), notes: d.notes || '' }),
  members: (d, id) => ({ id, name: d.userName || 'Chưa có tên', image: safeImage(d.userPhotoUrl), role: d.role || '', status: d.status || '', date: millis(d.joinedAt) }),
  logs: (d, id) => ({ id, name: d.action || 'Thao tác', user: d.userName || '', date: millis(d.timestamp) }),
  notifications: (d, id) => ({ id, name: d.title || 'Thông báo', type: d.type || '', date: millis(d.timestamp),
    message: typeof d.message === 'string' ? d.message : '', status: d.isRead ? 'read' : 'unread' }),
  audit: (d, id) => ({ id, name: d.action, target: d.target, date: millis(d.at), actor: d.actor })
};

export function adaptPlaceDetail(snapshot) {
  const place = display.places(snapshot.data(), snapshot.id);
  return { ...place, version: snapshot.updateTime.toMillis() };
}

export function dayRows(itinerary) {
  return (Array.isArray(itinerary) ? itinerary : []).slice(0, 120).map((day, i) => ({
    day: day.dayNumber || i + 1, date: millis(day.date),
    activities: (Array.isArray(day.activities) ? day.activities : []).slice(0, 250).map(a => ({
      id: a.id, name: a.title || 'Hoạt động', time: a.time || '', timeFixed: a.timeFixed ?? true,
      location: a.placeName || a.location || '', note: a.note || '', done: a.isDone === true,
      ...point(a.latitude,a.longitude), image: safeImage(a.imageUrl), type: short(a.type, 32)
    }))
  }));
}

export function totalsByCurrency(expenses) {
  const totals = new Map();
  for (const row of expenses) {
    if (!row.currency || finite(row.amount) === null) continue;
    totals.set(row.currency, (totals.get(row.currency) || 0) + row.amount);
  }
  return [...totals].map(([currency, amount]) => ({ currency, amount }));
}
