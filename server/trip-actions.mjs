import { AdminError, identifier, safeImage } from './contracts.mjs';
import { randomUUID } from 'node:crypto';

const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const minute = (time) => {
  const parts = /^(\d{1,2}):(\d{2})$/.exec(typeof time === 'string' ? time.trim() : '');
  if (!parts || Number(parts[1]) > 23 || Number(parts[2]) > 59) return Infinity;
  return Number(parts[1]) * 60 + Number(parts[2]);
};

export function revisionOf(snapshot) {
  const time = snapshot.updateTime;
  return time ? time.seconds + ':' + time.nanoseconds : null;
}

function requireCurrent(snapshot, revision) {
  if (!snapshot.exists) throw new AdminError(404, 'Không tìm thấy bản ghi.');
  if (!revision || revision !== revisionOf(snapshot)) {
    throw new AdminError(409, 'Bản ghi đã thay đổi. Hãy tải lại trước khi lưu.');
  }
}

function requireActive(snapshot) {
  if (!snapshot.exists) throw new AdminError(404, 'Không tìm thấy chuyến đi.');
  if (snapshot.get('deleting') === true) throw new AdminError(409, 'Chuyến đi đang được dọn dữ liệu.');
}

const allowedRole = (value) => value === 'EDITOR' || value === 'VIEWER';
const validReason = (value) => typeof value === 'string' && value.trim() && value.trim().length <= 240;

function joinedMember(entry, index, tripId, userId) {
  return entry.get('status') === 'JOINED' && entry.get('tripId') === tripId &&
    entry.get('userId') === userId && index.get('tripId') === tripId;
}

export async function writeTripSection(db, log, actor, tripId, section, data) {
  if (!validReason(data.reason)) throw new AdminError(400, 'Nhập lý do xử lý, tối đa 240 ký tự.');
  const reason = data.reason.trim();
  const action = data.action ?? 'update';
  if (!['update', 'create', 'remove'].includes(action) || (action === 'create' && section !== 'itinerary')) {
    throw new AdminError(400, 'Thao tác không hợp lệ.');
  }
  const recordId = action === 'create' ? randomUUID() : identifier(data.id);
  if (action === 'remove' && data.confirm !== recordId) {
    throw new AdminError(400, 'Nhập đúng mã bản ghi để xác nhận gỡ.');
  }
  const trip = db.collection('trips').doc(tripId);

  const appendTripLog = (tx, action, details) => {
    const ref = db.collection('tripLogs').doc(tripId).collection('logs').doc();
    tx.create(ref, { id: ref.id, tripId, userId: actor.uid, userName: 'TravelMate Admin', action, details, timestamp: Date.now() });
  };

  if (section === 'cover' && action === 'update') {
    await db.runTransaction(async tx => {
      const root = await tx.get(trip);
      const photo = await tx.get(trip.collection('photos').doc(recordId));
      requireActive(root);
      requireCurrent(root,data.revision);
      const url = safeImage(photo.get('url'));
      if (!photo.exists || photo.get('tripId') && photo.get('tripId') !== tripId ||
          (photo.get('state') || 'READY') !== 'READY' || !url) {
        throw new AdminError(409,'Ảnh đã đổi trạng thái hoặc chưa có địa chỉ bìa lâu dài.');
      }
      if (root.get('coverImageUrl') === url) return;
      tx.update(trip,{coverImageUrl:url});
      appendTripLog(tx,'Đã đổi ảnh bìa chuyến','Ảnh từ album chuyến');
      log(tx,actor,'Đã đổi ảnh bìa chuyến',tripId,{reason,recordId});
    });
    return;
  }

  if (section === 'itinerary') {
    const hasCoordinates = action !== 'remove' && (Boolean(data.latitude) || Boolean(data.longitude));
    const latitude = Number(data.latitude), longitude = Number(data.longitude);
    if (hasCoordinates && (data.latitude == null || data.latitude === '' || data.longitude == null || data.longitude === '' ||
        !Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) ||
        Math.abs(longitude) > 180 || (latitude === 0 && longitude === 0))) {
      throw new AdminError(400,'Nhập đủ vĩ độ và kinh độ hợp lệ.');
    }
    const position = hasCoordinates ? {latitude,longitude} : {};
    const image = action !== 'remove' && data.imageUrl ? safeImage(data.imageUrl) : '';
    if (action !== 'remove' && data.imageUrl && !image) throw new AdminError(400,'URL ảnh hoạt động không hợp lệ.');
    const title = typeof data.title === 'string' && data.title.trim();
    const time = typeof data.time === 'string' && data.time.trim();
    const badFields = !title || title.length > 160 || !timePattern.test(time) ||
      typeof data.note !== 'string' || data.note.length > 1200;
    if ((action !== 'remove' && badFields) || !Number.isInteger(data.dayIndex) || data.dayIndex < 0) {
      throw new AdminError(400, 'Nhập tên, giờ dạng HH:mm và ghi chú hợp lệ.');
    }
    if (action === 'create' && (typeof data.timeFixed !== 'boolean' || typeof data.location !== 'string' || data.location.length > 240)) {
      throw new AdminError(400, 'Kiểm tra loại giờ và địa điểm của hoạt động.');
    }
    await db.runTransaction(async tx => {
      const snapshot = await tx.get(trip);
      requireActive(snapshot);
      requireCurrent(snapshot, data.revision);
      const itinerary = snapshot.get('itinerary');
      const day = Array.isArray(itinerary) && itinerary[data.dayIndex];
      const activities = day?.activities;
      if (!Array.isArray(activities) || (action !== 'create' && activities.filter(item => item?.id === recordId).length !== 1)) {
        throw new AdminError(409, 'Hoạt động đã chuyển ngày, bị xóa hoặc trùng mã.');
      }
      let dayActivities;
      let label;
      let titleForLog;
      if (action === 'create') {
        if (activities.length >= 250) throw new AdminError(409, 'Ngày này đã có quá nhiều hoạt động cho màn quản trị.');
        dayActivities = [...activities, { id:recordId, title, time, timeFixed:data.timeFixed, location:data.location.trim(),
          note:data.note.trim(), type:'Sightseeing', isDone:false, ...position, ...(image && {imageUrl:image}) }];
        if (dayActivities.every(item => item && (item.timeFixed ?? true))) {
          dayActivities.sort((a, b) => minute(a.time) - minute(b.time));
        }
        label = 'Đã thêm hoạt động';
        titleForLog = title;
      } else {
        const existing = activities.find(item => item?.id === recordId);
        if (action === 'remove') {
          const linked = db.collection('expenses').where('tripId','==',tripId).where('activityId','==',recordId).limit(1);
          if (existing.linkedExpenseId || existing.imageUrl || !(await tx.get(linked)).empty) {
            throw new AdminError(409, 'Hoạt động còn gắn khoản chi hoặc ảnh. Giải quyết tham chiếu trước khi gỡ.');
          }
          dayActivities = activities.filter(item => item?.id !== recordId);
          label = 'Đã xóa hoạt động';
          titleForLog = existing.title || 'Hoạt động';
        } else {
          if ((existing.timeFixed ?? true) === true && existing.time && existing.time !== time) {
            throw new AdminError(409, 'Hoạt động có giờ cố định. Ca hỗ trợ này chỉ cho phép cập nhật tên và ghi chú.');
          }
          const updated = { ...existing, title, time, note: data.note.trim(), ...position, ...(image && {imageUrl:image}) };
          dayActivities = activities.map(item => item?.id === recordId ? updated : item);
          label = 'Đã sửa hoạt động';
          titleForLog = title;
        }
      }
      const next = itinerary.map((value, index) => index !== data.dayIndex ? value : {
        ...day, activities: dayActivities
      });
      tx.update(trip, { itinerary: next });
      appendTripLog(tx, label, titleForLog);
      log(tx, actor, label, tripId, { reason, recordId });
    });
    return;
  }

  if (section === 'stays') {
    if (action === 'update' && (typeof data.notes !== 'string' || data.notes.length > 1200)) {
      throw new AdminError(400, 'Ghi chú tối đa 1.200 ký tự.');
    }
    const stay = trip.collection('stays').doc(recordId);
    await db.runTransaction(async tx => {
      const [root, current] = await Promise.all([tx.get(trip), tx.get(stay)]);
      requireActive(root);
      requireCurrent(current, data.revision);
      if (current.get('status') !== 'shortlist' || current.get('tripId') !== tripId) {
        throw new AdminError(409, 'Chỉ cập nhật lựa chọn lưu trú trong danh sách cân nhắc của chuyến.');
      }
      if (action === 'remove') {
        if (current.get('addToItinerary') === true || current.get('addToExpenses') === true || current.get('confirmationCode')) {
          throw new AdminError(409, 'Phương án còn thông tin liên quan đến lịch trình, chi phí hoặc xác nhận.');
        }
        tx.delete(stay);
        log(tx, actor, 'Bỏ phương án lưu trú', tripId, { reason, recordId });
      } else {
        tx.update(stay, { notes: data.notes.trim(), updatedAt: Date.now() });
        log(tx, actor, 'Sửa ghi chú lưu trú', tripId, { reason, recordId });
      }
    });
    return;
  }

  if (section === 'members') {
    if (action === 'update' && !allowedRole(data.role) && data.role !== 'OWNER') throw new AdminError(400, 'Vai trò thành viên không hợp lệ.');
    if (action === 'update' && data.role === 'OWNER' && data.confirm !== recordId) {
      throw new AdminError(400, 'Nhập đúng mã thành viên nhận quyền để xác nhận chuyển chủ.');
    }
    const members = db.collection('tripMembers').doc(tripId).collection('members');
    const userIndex = (uid) => db.collection('userTrips').doc(uid).collection('trips').doc(tripId);
    const target = members.doc(recordId);
    const notice = db.collection('notifications').doc(recordId).collection('items').doc();
    await db.runTransaction(async tx => {
      const root = await tx.get(trip);
      requireActive(root);
      const oldOwner = identifier(root.get('userId'));
      if (oldOwner === recordId) throw new AdminError(409, 'Thành viên này đang là chủ chuyến đi.');
      const [current, index, owner, ownerIndex] = await Promise.all([
        tx.get(target), tx.get(userIndex(recordId)), tx.get(members.doc(oldOwner)), tx.get(userIndex(oldOwner))
      ]);
      requireCurrent(current, data.revision);
      if (!joinedMember(current, index, tripId, recordId) || !allowedRole(current.get('role')) ||
          !joinedMember(owner, ownerIndex, tripId, oldOwner) || owner.get('role') !== 'OWNER') {
        throw new AdminError(409, 'Dữ liệu thành viên và chỉ mục chưa nhất quán. Hãy đối soát trước khi đổi quyền.');
      }
      if (action === 'remove') {
        tx.delete(target);
        tx.delete(userIndex(recordId));
        appendTripLog(tx, 'Đã gỡ thành viên', current.get('userName') || 'Thành viên');
        log(tx, actor, 'Đã gỡ thành viên', tripId, { reason, recordId, previousRole:current.get('role') });
        return;
      }
      if (current.get('role') === data.role) return;
      if (data.role === 'OWNER') {
        if (revisionOf(root) !== data.tripRevision) throw new AdminError(409, 'Chuyến đi đã thay đổi. Hãy tải lại trước khi chuyển chủ.');
        tx.update(members.doc(oldOwner), { role: 'EDITOR' });
        tx.update(trip, { userId: recordId });
      }
      tx.update(target, { role: data.role });
      const label = { OWNER: 'chủ chuyến', EDITOR: 'người chỉnh sửa', VIEWER: 'người xem' }[data.role];
      tx.create(notice, { id: notice.id, userId: recordId, tripId, type: 'role_change', title: 'Vai trò trong chuyến đã thay đổi',
        message: 'Bạn là ' + label + ' trong chuyến ' + (root.get('name') || '') + '.', timestamp: Date.now(), isRead: false });
      const labelForLog = data.role === 'OWNER' ? 'Đã chuyển chủ chuyến' : 'Đã thay đổi vai trò thành viên';
      appendTripLog(tx, labelForLog, (current.get('userName') || 'Thành viên') + ' · ' + label);
      log(tx, actor, labelForLog, tripId, { reason, recordId, previousRole: current.get('role'), nextRole: data.role });
    });
    return;
  }

  throw new AdminError(405, 'Mục này chưa hỗ trợ chỉnh sửa.');
}
