import { FieldPath, FieldValue } from 'firebase-admin/firestore';
import { AdminError, adaptPlaceDetail, assertAccess, dayRows, display, identifier, permissionFor, placeInput, totalsByCurrency } from './contracts.mjs';
import { revisionOf, writeTripSection } from './trip-actions.mjs';
import { correctTripExpense, sendAccountNotice } from './support-actions.mjs';
import { loadReport, reportFilters } from './reports.mjs';
import { routeForDay } from './routes.mjs';
import { hasPrivateMedia, tripPhoto } from './media.mjs';

const now = () => FieldValue.serverTimestamp();
const required = (value, message) => {
  if (!value.exists) throw new AdminError(404, message);
  return value;
};
const limit = (q) => Math.min(50, Math.max(1, Number(q.get('limit')) || 25));
const searchText = value => String(value).normalize('NFD').replace(/\p{Mark}/gu,'').replace(/[đĐ]/g,'d').toLowerCase().trim();
async function page(query, params, mapper, filter) {
  const size = Math.trunc(limit(params));
  let sorted = query.orderBy(FieldPath.documentId());
  if (params.has('after')) sorted = sorted.startAfter(identifier(params.get('after')));
  const rows = [];
  const batchSize = filter ? 200 : size;
  let cursor = null;
  for (let pass = 0; pass < (filter ? 5 : 1); pass++) {
    const batch = await (cursor ? sorted.startAfter(cursor) : sorted).limit(batchSize + 1).get();
    for (let index = 0; index < Math.min(batchSize, batch.size); index++) {
      const doc = batch.docs[index];
      const row = mapper(doc.data(), doc.id, doc);
      if (!filter || filter(row,doc)) rows.push(row);
      cursor = doc.id;
      if (rows.length === size) return { rows, next: index < batch.size - 1 ? cursor : null };
    }
    if (batch.size <= batchSize) return { rows, next:null };
  }
  return { rows, next:cursor };
}
function listingFilter(params, { regional = false, dates = false } = {}) {
  const term = searchText(params.get('q')?.slice(0,160) || '');
  const status = params.get('status');
  const region = regional ? params.get('province') : null;
  const image = params.get('image');
  const range = dates && params.has('from') && params.has('to') ? reportFilters(params) : null;
  if (!term && !status && !region && !image && !range) return undefined;
  return (row,doc) => {
    if (status && row.status !== status || region && row.province !== region) return false;
    if (image === 'missing' && row.image || image === 'present' && !row.image) return false;
    if (range) {
      const at = doc.get('createdAt');
      const time = typeof at?.toMillis === 'function' ? at.toMillis() : at;
      if (!Number.isFinite(time) || time < range.start || time >= range.end) return false;
    }
    return !term || searchText([row.name,row.destination,row.location,row.province,row.id,row.comment].filter(Boolean).join(' ')).includes(term);
  };
}
async function allExpenseTotals(query) {
  let cursor;
  const totals = new Map();
  do {
    const sorted = query.orderBy(FieldPath.documentId()).limit(300);
    const batch = await (cursor ? sorted.startAfter(cursor) : sorted).get();
    for (const row of totalsByCurrency(batch.docs.map(doc => doc.data()))) {
      totals.set(row.currency, (totals.get(row.currency) || 0) + row.amount);
    }
    cursor = batch.size === 300 ? batch.docs.at(-1) : null;
  } while (cursor);
  return [...totals].map(([currency, amount]) => ({ currency, amount }));
}

async function notificationPage(collection, params) {
  const size = Math.trunc(limit(params));
  let query = collection.orderBy('timestamp', 'desc').orderBy(FieldPath.documentId(), 'desc');
  if (params.has('after')) {
    const cursor = await collection.doc(identifier(params.get('after'))).get();
    if (!cursor.exists || cursor.get('timestamp') == null) {
      throw new AdminError(409, 'Danh sách thông báo đã thay đổi. Vui lòng tải lại trang đầu.');
    }
    query = query.startAfter(cursor);
  }
  const result = await query.limit(size + 1).get();
  return { rows:result.docs.slice(0,size).map(doc => display.notifications(doc.data(),doc.id)),
    next:result.size > size ? result.docs[size - 1].id : null };
}

export function adminService(db, auth) {
  const log = (tx, actor, action, target, details) => {
    tx.create(db.collection('adminAudit').doc(), { actor: actor.uid, action, target, ...details, at: now() });
  };
  async function session(token) {
    let uid;
    try { uid = (await auth.verifyIdToken(token, true)).uid; }
    catch { throw new AdminError(401, 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ.'); }
    const [profile, grant] = await Promise.all([db.collection('users').doc(uid).get(), db.collection('adminRoles').doc(uid).get()]);
    const role = grant.get('role');
    const rights = permissionFor(role);
    if (!rights || grant.get('enabled') !== true || profile.get('isBlocked') === true) {
      throw new AdminError(403, 'Tài khoản chưa có quyền Web Admin.');
    }
    return { uid, role, rights, name: profile.get('fullName') || profile.get('displayName') || 'Quản trị viên' };
  }

  async function assertScope(actor, type, id) {
    if (actor.role === 'systemAdmin') return;
    const grant = await db.collection('adminSupportGrants').doc(actor.uid).collection(type).doc(id).get();
    if (grant.get('enabled') !== true) throw new AdminError(403, 'Đối tượng chưa được cấp cho hồ sơ hỗ trợ của bạn.');
  }

  async function read(actor, resource, id, params) {
    if (resource === 'session') return actor;
    assertAccess(actor, resource);
    if (resource === 'dashboard') {
      const counts = await Promise.all(['users', 'destinations', 'trips'].map(async collection =>
        (await db.collection(collection).count().get()).data().count));
      return { users: counts[0], places: counts[1], trips: counts[2], updatedAt: Date.now() };
    }
    if (resource === 'reports') return loadReport(db,auth,params);
    if (resource === 'operations') {
      await db.doc('adminSettings/general').get();
      return { firestore:'available', observedAt:Date.now(), goongConfigured:Boolean(process.env.ADMIN_GOONG_API_KEY),
        privateMediaConfigured:hasPrivateMedia() };
    }
    if (resource === 'settings') {
      const data = (await db.doc('adminSettings/general').get()).data() || {};
      return { supportEmail: data.supportEmail || '', heading: data.heading || 'TravelMate Admin' };
    }
    if (resource === 'places') {
      const col = db.collection('destinations');
      if (!id) return page(col, params, display.places, listingFilter(params,{regional:true}));
      const snapshot = required(await col.doc(id).get(), 'Điểm đến không tồn tại.');
      return adaptPlaceDetail(snapshot);
    }
    if (resource === 'reviews') {
      const place = identifier(params.get('destinationId'));
      return page(db.collection('reviews').doc(place).collection('items'), params,
        (value,key,doc) => ({ ...display.reviews(value,key), revision:revisionOf(doc) }), listingFilter(params));
    }
    if (resource === 'audit') return page(db.collection('adminAudit'), params, display.audit);
    if (resource === 'users' || resource === 'trips') {
      const col = db.collection(resource);
      if (!id) {
        if (actor.role !== 'systemAdmin') {
          const grants = db.collection('adminSupportGrants').doc(actor.uid).collection(resource).where('enabled', '==', true);
          const grantPage = await page(grants, params, (_data, recordId) => recordId);
          return { rows: (await Promise.all(grantPage.rows.map(async recordId => {
            const snap = await col.doc(recordId).get();
            return snap.exists ? display[resource](snap.data(), snap.id) : null;
          }))).filter(Boolean), next: grantPage.next };
        }
        return page(col, params, display[resource], listingFilter(params,{regional:resource === 'trips',dates:resource === 'trips'}));
      }
      await assertScope(actor, resource, id);
      const snap = required(await col.doc(id).get(), 'Bản ghi không tồn tại.');
      const record = display[resource](snap.data(), id);
      if (resource === 'users') return record;
      return { ...record, days: dayRows(snap.get('itinerary')), version: snap.updateTime.toMillis(), revision: revisionOf(snap) };
    }
    if (resource === 'notifications') {
      const uid = identifier(params.get('uid'));
      await assertScope(actor, 'users', uid);
      return notificationPage(db.collection('notifications').doc(uid).collection('items'), params);
    }
    const tripId = identifier(params.get('tripId'));
    await assertScope(actor, 'trips', tripId);
    required(await db.collection('trips').doc(tripId).get(), 'Chuyến đi không tồn tại.');
    if (resource === 'finance') {
      const query = db.collection('expenses').where('tripId', '==', tripId);
      const [result, totals] = await Promise.all([page(query, params, (data, key, snap) => ({
        ...display.expenses(data,key), revision:revisionOf(snap)
      })), allExpenseTotals(query)]);
      return { ...result, totals };
    }
    if (resource === 'stays') return page(db.collection('trips').doc(tripId).collection('stays'),params,display.stays);
    if (resource === 'media') {
      const result = await page(db.collection('trips').doc(tripId).collection('photos'),params,(data,key) => ({data,key}));
      const rows = [];
      for (let index = 0; index < result.rows.length; index += 4) {
        rows.push(...await Promise.all(result.rows.slice(index,index+4).map(({data,key}) => tripPhoto(data,key,tripId))));
      }
      return { ...result,rows };
    }
    throw new AdminError(404, 'Không tìm thấy chức năng.');
  }

  async function tripSection(actor, trip, section, params) {
    assertAccess(actor, 'trips');
    await assertScope(actor, 'trips', trip);
    const root = required(await db.collection('trips').doc(trip).get(), 'Chuyến đi không tồn tại.');
    if (section === 'route') return routeForDay(root.data(),params);
    const paths = {
      members: 'tripMembers/' + trip + '/members',
      stays: 'trips/' + trip + '/stays',
      logs: 'tripLogs/' + trip + '/logs'
    };
    if (!Object.hasOwn(paths, section)) throw new AdminError(404, 'Không tìm thấy mục của chuyến.');
    return page(db.collection(paths[section]), params, (data, id, snap) => ({
      ...display[section](data, id), revision: revisionOf(snap)
    }));
  }

  async function userSection(actor,uid,section,params) {
    assertAccess(actor,'users');
    await assertScope(actor,'users',uid);
    const user = db.collection('users').doc(uid);
    required(await user.get(),'Hồ sơ không tồn tại.');
    if (section === 'wishlist') return page(user.collection('savedPlaces'),params,display.places);
    assertAccess(actor,'finance');
    if (section === 'budgets') return page(db.collection('budgets').doc(uid).collection('months'),params,(row,id) => ({
      id, name:row.month || id, amount:Number.isFinite(row.amount) ? row.amount : null, currency:row.currency || '',
      threshold:Number.isFinite(row.thresholdPercent) ? row.thresholdPercent + '%' : '',
      status:row.hasNotifiedThreshold === true ? 'thresholdNotified' : 'thresholdPending'
    }));
    if (section === 'personal-expenses') {
      const query = db.collection('expenses').where('userId','==',uid);
      return page(query,params,display.expenses,(_row,doc) => !doc.get('tripId') || doc.get('tripId') === 'global');
    }
    throw new AdminError(404,'Không tìm thấy mục của hồ sơ.');
  }

  async function updateTripSection(actor, trip, section, data) {
    assertAccess(actor, 'writeTrips');
    await writeTripSection(db, log, actor, trip, section, data);
    return { saved: true };
  }

  async function write(actor, resource, id, data) {
    if (resource === 'reviews' && id) {
      assertAccess(actor,'moderateReviews');
      const destination = identifier(data.destinationId);
      const reason = typeof data.reason === 'string' && data.reason.trim();
      if (!reason || reason.length > 240 || !['hidden','visible'].includes(data.status)) {
        throw new AdminError(400,'Cần trạng thái và lý do kiểm duyệt.');
      }
      const ref = db.doc('reviews/' + destination + '/items/' + id);
      await db.runTransaction(async tx => {
        const current = required(await tx.get(ref),'Đánh giá không tồn tại.');
        if (data.revision !== revisionOf(current)) throw new AdminError(409,'Đánh giá đã thay đổi. Hãy tải lại.');
        const owner = identifier(current.get('userId'));
        const copy = required(await tx.get(db.doc('user_reviews/' + owner + '/items/' + id)),'Chưa tìm thấy bản đánh giá của tác giả.');
        if (copy.get('userId') !== owner || copy.get('destinationId') !== destination) {
          throw new AdminError(409,'Hai bản ghi đánh giá chưa khớp.');
        }
        if ((current.get('moderationStatus') || 'visible') === data.status) return;
        const place = await tx.get(db.doc('destinations/' + destination));
        const reviews = place.exists ? await tx.get(ref.parent.select('rating','moderationStatus').limit(2001)) : null;
        if (reviews?.size > 2000) throw new AdminError(409,'Cần tổng hợp đánh giá trước khi kiểm duyệt điểm đến này.');
        const updates = { moderationStatus:data.status === 'visible' ? FieldValue.delete() : 'hidden' };
        tx.update(ref,updates);
        tx.update(copy.ref,updates);
        if (reviews) {
          const scores = reviews.docs.filter(doc => doc.id === id ? data.status === 'visible' : doc.get('moderationStatus') !== 'hidden')
            .map(doc => doc.get('rating')).filter(value => Number.isFinite(value) && value >= 1 && value <= 5);
          tx.update(place.ref,{ reviewCount:scores.length,rating:scores.length ? scores.reduce((a,b) => a+b,0)/scores.length : 0 });
        }
        log(tx,actor,data.status === 'hidden' ? 'Ẩn khỏi giao diện đánh giá' : 'Khôi phục đánh giá',id,{ destination,reason });
      });
      return { saved:true };
    }
    if (resource === 'finance' && id) {
      assertAccess(actor, 'writeFinance');
      return correctTripExpense(db, log, actor, id, data);
    }
    if (resource === 'notifications' && !id) {
      assertAccess(actor, 'sendNotifications');
      return sendAccountNotice(db, log, actor, data);
    }
    if (resource === 'users' && id) {
      assertAccess(actor, 'writeUsers');
      if (id === actor.uid || typeof data.blocked !== 'boolean' || typeof data.reason !== 'string' ||
        !data.reason.trim() || data.reason.length > 240) throw new AdminError(400, 'Cần trạng thái hợp lệ và lý do (tối đa 240 ký tự).');
      await db.runTransaction(async tx => {
        const ref = db.collection('users').doc(id);
        const grantRef = db.collection('adminRoles').doc(id);
        const [profile, grant] = await Promise.all([tx.get(ref), tx.get(grantRef)]);
        required(profile, 'Không tìm thấy tài khoản.');
        if (grant.get('enabled') === true) throw new AdminError(409, 'Tài khoản quản trị cần quy trình vận hành riêng.');
        if ((profile.get('isBlocked') === true) === data.blocked) return;
        tx.update(ref, { isBlocked: data.blocked, blockedReason: data.blocked ? data.reason.trim() : null });
        log(tx, actor, data.blocked ? 'Khóa hồ sơ Android' : 'Mở khóa hồ sơ Android', id, { reason: data.reason.trim() });
      });
      return read(actor, resource, id, new URLSearchParams());
    }
    if (resource === 'places') {
      assertAccess(actor, 'writePlaces');
      const values = placeInput(data);
      const ref = id ? db.collection('destinations').doc(id) : db.collection('destinations').doc();
      await db.runTransaction(async tx => {
        const current = await tx.get(ref);
        const catalogStatus = values.catalogStatus || current.get('catalogStatus') || 'published';
        if (id) {
          required(current, 'Điểm đến không tồn tại.');
          const version = current.updateTime.toMillis();
          if (data.version !== version) throw new AdminError(409, 'Điểm đến đã thay đổi. Hãy tải lại rồi thử lại.');
          tx.update(ref, { ...values, catalogStatus, adminUpdatedAt: now() });
        } else tx.create(ref, { ...values, id: ref.id, rating: 0, reviewCount: 0,
          isPromoted: values.isPromoted || false, isUnesco: false, catalogStatus, createdAt:Date.now(), adminUpdatedAt: now(),
          imageUrls:values.imageUrls || [] });
        log(tx, actor, id ? 'Sửa điểm đến' : 'Tạo điểm đến', ref.id, {});
      });
      return read(actor, resource, ref.id, new URLSearchParams());
    }
    if (resource === 'trips' && id) {
      assertAccess(actor, 'writeTrips');
      const name = typeof data.name === 'string' && data.name.trim();
      const reason = typeof data.reason === 'string' && data.reason.trim();
      if (!name || name.length > 160 || !reason || reason.length > 240 || typeof data.description !== 'string' ||
        data.description.length > 2500) throw new AdminError(400, 'Kiểm tra tên chuyến, mô tả và lý do.');
      await db.runTransaction(async tx => {
        const ref = db.collection('trips').doc(id);
        const current = required(await tx.get(ref), 'Chuyến đi không tồn tại.');
        if (current.get('deleting') === true || current.updateTime.toMillis() !== data.version) {
          throw new AdminError(409, 'Chuyến đã thay đổi hoặc đang được dọn. Hãy tải lại.');
        }
        tx.update(ref, { name, description: data.description.trim() });
        log(tx, actor, 'Sửa thông tin chuyến', id, { reason });
      });
      return read(actor, 'trips', id, new URLSearchParams());
    }
    if (resource === 'settings' && !id) {
      assertAccess(actor, 'writeSettings');
      const heading = typeof data.heading === 'string' ? data.heading.trim() : '';
      const supportEmail = typeof data.supportEmail === 'string' ? data.supportEmail.trim() : '';
      if (!heading || heading.length > 80 || supportEmail.length > 120 ||
        (supportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail))) throw new AdminError(400, 'Cấu hình hoặc email hỗ trợ không hợp lệ.');
      await db.runTransaction(async tx => {
        tx.set(db.doc('adminSettings/general'), { heading, supportEmail, updatedAt: now() }, { merge: true });
        log(tx, actor, 'Lưu cài đặt Web Admin', 'general', {});
      });
      return read(actor, resource, null, new URLSearchParams());
    }
    throw new AdminError(405, 'Thao tác ghi này chưa được hỗ trợ.');
  }

  return { session, read, write, tripSection, userSection, updateTripSection };
}
