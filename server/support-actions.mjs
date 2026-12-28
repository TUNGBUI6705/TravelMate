import { AdminError, identifier } from './contracts.mjs';
import { revisionOf } from './trip-actions.mjs';

function text(value, max) {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return trimmed.length <= max ? trimmed : '';
}

export async function correctTripExpense(db, log, actor, id, data) {
  const tripId = identifier(data.tripId);
  if (tripId === 'global') throw new AdminError(400, 'Chỉ điều chỉnh khoản chi thuộc chuyến đi.');
  const amount = data.amount;
  const reason = text(data.reason, 240);
  const description = typeof data.description === 'string' ? data.description.trim() : null;
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0 || !reason ||
      description === null || description.length > 500) {
    throw new AdminError(400, 'Số tiền phải lớn hơn 0, nội dung tối đa 500 ký tự và cần có lý do.');
  }

  return db.runTransaction(async tx => {
    const trip = db.collection('trips').doc(tripId);
    const expense = db.collection('expenses').doc(id);
    const [root, current] = await Promise.all([tx.get(trip), tx.get(expense)]);
    if (!root.exists || !current.exists || current.get('tripId') !== tripId) {
      throw new AdminError(404, 'Không tìm thấy khoản chi trong chuyến đã chọn.');
    }
    if (root.get('deleting') === true || revisionOf(current) !== data.revision) {
      throw new AdminError(409, 'Khoản chi đã thay đổi hoặc chuyến đang dọn dữ liệu. Hãy tải lại.');
    }
    const currency = current.get('currency');
    if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency) || currency !== data.currency) {
      throw new AdminError(409, 'Không xác nhận được nguyên tệ hiện tại. Hãy đối soát khoản chi.');
    }
    const beforeAmount = current.get('amount');
    if (typeof beforeAmount !== 'number' || !Number.isFinite(beforeAmount) || beforeAmount <= 0) {
      throw new AdminError(409, 'Số tiền gốc cần được đối soát trước khi điều chỉnh.');
    }
    if (beforeAmount === amount && (current.get('description') || '') === description) return { saved:true, changed:false };
    tx.update(expense, { amount, description });

    const ref = db.collection('tripLogs').doc(tripId).collection('logs').doc();
    const label = 'Đã điều chỉnh khoản chi';
    tx.create(ref, { id:ref.id, tripId, userId:actor.uid, userName:'TravelMate Admin', action:label,
      details:currency, timestamp:Date.now() });
    log(tx, actor, label, tripId, { recordId:id, reason, beforeAmount, amount, currency });
    return { saved:true, changed:true };
  });
}

export async function sendAccountNotice(db, log, actor, data) {
  const uid = identifier(data.uid);
  const requestId = identifier(data.requestId);
  const title = text(data.title, 100);
  const message = text(data.message, 1000);
  const reason = text(data.reason, 240);
  if (data.confirm !== uid || !title || !message || !reason || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestId)) {
    throw new AdminError(400, 'Xác nhận UID, nhập tiêu đề, nội dung và lý do hợp lệ.');
  }

  const request = db.collection('adminNotificationRequests').doc(requestId);
  const recipient = db.collection('users').doc(uid);
  const notice = db.collection('notifications').doc(uid).collection('items').doc('admin-' + requestId);
  return db.runTransaction(async tx => {
    const [receipt, profile] = await Promise.all([tx.get(request), tx.get(recipient)]);
    if (receipt.exists) {
      const previous = receipt.data();
      if (previous.actor !== actor.uid || previous.uid !== uid || previous.title !== title ||
          previous.message !== message || previous.reason !== reason) {
        throw new AdminError(409, 'Mã yêu cầu đã dùng cho một thông báo khác.');
      }
      return { id:notice.id, status:'saved', duplicate:true };
    }
    if (!profile.exists) throw new AdminError(404, 'Không tìm thấy người nhận.');
    if (profile.get('isBlocked') === true) throw new AdminError(409, 'Tài khoản nhận thông báo đang bị khóa.');

    const timestamp = Date.now();
    tx.create(notice, { id:notice.id, userId:uid, title, message, type:'info', timestamp, isRead:false });
    tx.create(request, { id:notice.id, actor:actor.uid, uid, title, message, reason, timestamp });
    log(tx, actor, 'Gửi thông báo trong ứng dụng', uid, { recordId:notice.id, reason });
    return { id:notice.id, status:'saved', duplicate:false };
  });
}
