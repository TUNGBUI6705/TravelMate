import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { accounts, demoPassword, requireDemo } from './demo-emulator.mjs';
import { initializeApp, deleteApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import { collection, connectFirestoreEmulator, doc, getDocFromServer, getDocsFromServer, getFirestore, query, setDoc, where, writeBatch } from 'firebase/firestore';
import { initializeApp as initializeAdmin, deleteApp as deleteAdmin } from 'firebase-admin/app';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
requireDemo();
const origin = 'http://127.0.0.1:8790/api/';
async function signIn(person) {
  const response = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key', {
    method:'POST', headers:{ 'Content-Type':'application/json' },
    body:JSON.stringify({ email:person.email, password:demoPassword, returnSecureToken:true })
  });
  assert.equal(response.status, 200);
  return (await response.json()).idToken;
}
async function call(token, path, expected = 200, method = 'GET', data) {
  const response = await fetch(origin + path, { method, headers: { ...(token ? { Authorization:'Bearer ' + token } : {}),
    ...(data ? { 'Content-Type':'application/json' } : {}) }, body: data ? JSON.stringify(data) : undefined });
  const body = await response.json();
  assert.equal(response.status, expected, path + ': ' + JSON.stringify(body));
  return body;
}
const [admin, support, traveler, analyst] = await Promise.all(Object.values(accounts).map(signIn));
await call(null,'session',401);
await call(traveler,'session',403);
assert.equal((await call(admin,'session')).role,'systemAdmin');
assert.equal((await call(support,'trips')).rows[0].id,'hoi-an');
await call(support,'reports',403);
await call(analyst,'users',403);
await call(analyst,'places/chua-cau',403);
await call(support,'users/' + accounts.admin.uid + '/wishlist',403);
assert.equal((await call(admin,'places?q=chua+cau')).rows[0].id,'chua-cau');
assert.equal((await call(admin,'places/chua-cau')).image,'/travelmate-hoi-an.jpg');
assert.equal((await call(admin,'trips/hoi-an/route?day=0')).ready,false);
await call(admin,'trips/hoi-an/route?day=2',400);
const scopeReport = 'reports?from=2026-12-28&to=2026-12-28';
const vnd = await call(admin,scopeReport + '&currency=VND');
assert.deepEqual((await call(analyst,scopeReport + '&currency=VND')).totals,vnd.totals);
assert.equal(vnd.totals.amount,180000);
assert.equal(vnd.totals.trips,1);
assert.equal(vnd.totals.reviews,1);
assert.equal(vnd.totals.photos,1);
assert.equal((await call(admin,scopeReport + '&currency=USD')).totals.amount,7.5);
await call(admin,'reports?from=2026-02-31&to=2026-12-31',400);
await call(support,'users/' + accounts.admin.uid,403);
await call(support,'users/' + accounts.traveler.uid,403,'PATCH',{ blocked:true, reason:'Minh họa' });
const trip = await call(admin,'trips/hoi-an');
assert.equal(trip.days[0].activities[0].timeFixed,true);
await call(support,'trips/hoi-an',403,'PATCH',{ name:'Chuyến đã sửa', description:'', reason:'Kiểm tra quyền', version:trip.version });
const updatedTrip = await call(admin,'trips/hoi-an',200,'PATCH',{ name:'Cuối tuần ở Hội An', description:'Lịch trình 2 ngày', reason:'Đối soát QA', version:trip.version });
assert.deepEqual(updatedTrip.days, trip.days);
await call(admin,'trips/hoi-an',409,'PATCH',{ name:'Bản cũ', description:'', reason:'Đối soát QA', version:trip.version });
assert.equal((await call(admin,'trips/hoi-an/members')).rows.find(item => item.id === accounts.traveler.uid).role,'OWNER');
assert.equal((await call(admin,'trips/hoi-an/stays')).rows[0].status,'shortlist');
assert.equal((await call(admin,'trips/hoi-an/logs')).rows.length,1);
assert.equal((await call(admin,'media?tripId=hoi-an')).rows.length,1);
assert.equal((await call(admin,'notifications?uid=' + accounts.traveler.uid)).rows.length,1);
assert.equal((await call(admin,'reviews?destinationId=chua-cau')).rows[0].id,'review-qa');
assert.doesNotMatch(JSON.stringify(trip), /inviteCode|shareToken/);
const totals = await call(admin,'finance?tripId=hoi-an');
assert.deepEqual(Object.fromEntries(totals.totals.map(x => [x.currency,x.amount])), { VND:180000, USD:7.5 });
const location = await call(admin,'places/chua-cau');
const changed = await call(admin,'places/chua-cau',200,'PATCH',{ ...location, name:'Chùa Cầu Hội An' });
assert.equal(changed.name,'Chùa Cầu Hội An');
assert.equal(changed.reviewCount,1);
await call(admin,'places/chua-cau',409,'PATCH',{ ...location, name:'Bản cũ' });
const created = await call(admin,'places',200,'POST',{ name:'Điểm QA mới', location:'Hội An', latitude:15.9, longitude:108.3, categoryTags:['CULTURE'] });
assert.equal((await call(admin,'places/' + created.id)).location,'Hội An');
const userPath = 'users/' + accounts.traveler.uid;
assert.equal((await call(admin,userPath,200,'PATCH',{ blocked:true, reason:'Đối soát QA' })).status,'blocked');
assert.equal((await call(admin,userPath,200,'PATCH',{ blocked:false, reason:'Hoàn tất QA' })).status,'active');
await call(admin,'settings',200,'PATCH',{ heading:'TravelMate QA', supportEmail:'help@travelmate.test' });
assert.equal((await call(admin,'audit')).rows.length >= 5,true);
const originalPlan = await call(admin,'trips/hoi-an');
const itineraryPath = 'trips/hoi-an/itinerary';
const itineraryEdit = { id:'bridge', dayIndex:0, time:'08:00', title:'Chùa Cầu', note:'Hẹn tại lối vào',
  reason:'Bổ sung hướng dẫn tập trung', revision:originalPlan.revision };
await call(support,itineraryPath,403,'PATCH',itineraryEdit);
await call(admin,itineraryPath,409,'PATCH',{ ...itineraryEdit, time:'09:00' });
await call(admin,itineraryPath,200,'PATCH',itineraryEdit);
await call(admin,itineraryPath,409,'PATCH',itineraryEdit);
const editedPlan = await call(admin,'trips/hoi-an');
assert.equal(editedPlan.days[0].activities[0].note,'Hẹn tại lối vào');
assert.equal(editedPlan.days[0].activities[0].latitude, originalPlan.days[0].activities[0].latitude);
assert.deepEqual(editedPlan.days[0].activities[1], originalPlan.days[0].activities[1]);
const stayPath = 'trips/hoi-an/stays';
const initialStay = (await call(admin,stayPath)).rows[0];
await call(admin,stayPath,200,'PATCH',{ id:initialStay.id, notes:'Xác nhận giờ nhận phòng với nơi lưu trú', reason:'Yêu cầu hỗ trợ', revision:initialStay.revision });
const editedStay = (await call(admin,stayPath)).rows[0];
assert.equal(editedStay.notes,'Xác nhận giờ nhận phòng với nơi lưu trú');
assert.equal(editedStay.price,initialStay.price);
assert.equal(editedStay.status,'shortlist');
const memberPath = 'trips/hoi-an/members';
const target = async () => (await call(admin,memberPath)).rows.find(item => item.id === 'demo-editor');
const initialMember = await target();
await call(admin,memberPath,200,'PATCH',{ id:initialMember.id, role:'EDITOR', reason:'Yêu cầu từ chủ chuyến', revision:initialMember.revision });
await call(admin,memberPath,409,'PATCH',{ id:initialMember.id, role:'VIEWER', reason:'Kiểm tra bản cũ', revision:initialMember.revision });
const editor = await target();
assert.equal(editor.role,'EDITOR');
const transfer = { id:editor.id, role:'OWNER', reason:'Yêu cầu qua hồ sơ hỗ trợ', revision:editor.revision, tripRevision:editedPlan.revision };
await call(admin,memberPath,400,'PATCH',{ ...transfer, confirm:'invalid' });
await call(admin,memberPath,200,'PATCH',{ ...transfer, confirm:editor.id });
const membersAfter = (await call(admin,memberPath)).rows;
assert.equal(membersAfter.find(item => item.id === editor.id).role,'OWNER');
assert.equal(membersAfter.find(item => item.id === accounts.traveler.uid).role,'EDITOR');
assert.equal((await call(admin,'notifications?uid=demo-editor')).rows.length,2);
const beforeAdd = await call(admin,'trips/hoi-an');
await call(admin,itineraryPath,200,'PATCH',{ action:'create', dayIndex:0, title:'Dừng nghỉ QA', time:'12:15', timeFixed:false,
  location:'Sông Hoài', note:'', reason:'Bổ sung điểm dừng QA', revision:beforeAdd.revision });
const afterAdd = await call(admin,'trips/hoi-an');
const newActivity = afterAdd.days[0].activities.find(item => item.name === 'Dừng nghỉ QA');
assert.equal(newActivity.timeFixed,false);
assert.equal(newActivity.location,'Sông Hoài');
assert.deepEqual(afterAdd.days[0].activities.slice(0,-1), beforeAdd.days[0].activities);
await call(admin,itineraryPath,409,'PATCH',{ action:'remove', id:'bridge', confirm:'bridge', dayIndex:0,
  reason:'Kiểm tra liên kết chi tiêu', revision:afterAdd.revision });
await call(admin,itineraryPath,400,'PATCH',{ action:'remove', id:newActivity.id, confirm:'incorrect', dayIndex:0,
  reason:'Kiểm tra mã xác nhận', revision:afterAdd.revision });
await call(admin,itineraryPath,200,'PATCH',{ action:'remove', id:newActivity.id, confirm:newActivity.id, dayIndex:0,
  reason:'Gỡ hoạt động thử', revision:afterAdd.revision });
assert.deepEqual((await call(admin,'trips/hoi-an')).days, beforeAdd.days);
const stays = (await call(admin,stayPath)).rows;
for (const [id, expected] of [['stay-referenced',409],['stay-qa-temp',200]]) {
  await call(admin,stayPath,expected,'PATCH',{ action:'remove', id, confirm:id, reason:'Đối soát shortlist',
    revision:stays.find(item => item.id === id).revision });
}
assert.equal((await call(admin,stayPath)).rows.some(item => item.id === 'stay-qa-temp'),false);
const helper = membersAfter.find(item => item.id === 'demo-helper');
await call(support,memberPath,403,'PATCH',{ action:'remove', id:helper.id, confirm:helper.id, reason:'Kiểm tra quyền', revision:helper.revision });
await call(admin,memberPath,409,'PATCH',{ action:'remove', id:editor.id, confirm:editor.id, reason:'Bảo vệ chủ chuyến', revision:(await target()).revision });
await call(admin,memberPath,200,'PATCH',{ action:'remove', id:helper.id, confirm:helper.id, reason:'Thành viên yêu cầu rời chuyến', revision:helper.revision });
const inspect = initializeAdmin({ projectId:'demo-travelmate' }, 'verify-index-removal');
try {
  const db = getAdminFirestore(inspect);
  const [member, index, expense] = await db.getAll(db.doc('tripMembers/hoi-an/members/demo-helper'),
    db.doc('userTrips/demo-helper/trips/hoi-an'), db.doc('expenses/lunch'));
  assert.equal(member.exists,false);
  assert.equal(index.exists,false);
  assert.equal(expense.get('activityId'),'bridge');
} finally { await deleteAdmin(inspect); }
const purchase = (await call(admin,'finance?tripId=hoi-an')).rows.find(item => item.id === 'lunch');
const correction = { tripId:'hoi-an', revision:purchase.revision, amount:195000, currency:'VND',
  description:'Ăn trưa · số tiền đã đối soát', reason:'Đối soát hóa đơn QA' };
await call(support,'finance/lunch',403,'PATCH',correction);
await call(admin,'finance/lunch',409,'PATCH',{ ...correction, currency:'USD' });
await call(admin,'finance/private',404,'PATCH',correction);
await call(admin,'finance/lunch',400,'PATCH',{ ...correction, amount:0 });
assert.equal((await call(admin,'finance/lunch',200,'PATCH',correction)).changed,true);
await call(admin,'finance/lunch',409,'PATCH',correction);
const corrected = await call(admin,'finance?tripId=hoi-an');
assert.deepEqual(Object.fromEntries(corrected.totals.map(x => [x.currency,x.amount])), { VND:195000, USD:7.5 });
const draft = { uid:accounts.traveler.uid, confirm:accounts.traveler.uid, requestId:randomUUID(),
  title:'Thông báo QA', message:'Khoản chi chuyến đã được đối soát.', reason:'Hỗ trợ người dùng QA' };
await call(support,'notifications',403,'POST',draft);
await call(admin,'notifications',400,'POST',{ ...draft, confirm:'invalid' });
const sent = await Promise.all([call(admin,'notifications',200,'POST',draft),call(admin,'notifications',200,'POST',draft)]);
assert.equal(sent[0].id,sent[1].id);
assert.equal(sent.filter(item => !item.duplicate).length,1);
await call(admin,'notifications',409,'POST',{ ...draft, title:'Nội dung khác' });
const notices = await call(admin,'notifications?uid=' + accounts.traveler.uid + '&limit=1');
const olderNotices = await call(admin,'notifications?uid=' + accounts.traveler.uid + '&after=' + notices.next);
assert.ok(olderNotices.rows.length >= 1);
assert.ok(olderNotices.rows.every(row => row.id !== notices.rows[0].id && row.date <= notices.rows[0].date));
assert.equal([...notices.rows,...olderNotices.rows].find(row => row.id === sent[0].id).status,'unread');
const mobile = initializeApp({ apiKey:'demo-key', projectId:'demo-travelmate' }, 'mobile-contract');
try {
  const auth = getAuth(mobile);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings:true });
  await signInWithEmailAndPassword(auth, accounts.traveler.email, demoPassword);
  const store = getFirestore(mobile);
  connectFirestoreEmulator(store, '127.0.0.1', 8080);
  assert.equal((await getDocFromServer(doc(store, 'destinations', 'chua-cau'))).get('name'), 'Chùa Cầu Hội An');
  const catalog = await getDocsFromServer(query(collection(store,'destinations'),where('catalogStatus','==','published')));
  assert.equal(catalog.docs.find(item => item.id === 'chua-cau').get('coverImage'),'/travelmate-hoi-an.jpg');
  assert.equal((await getDocFromServer(doc(store, 'trips', 'hoi-an'))).get('description'), 'Lịch trình 2 ngày');
  assert.equal((await getDocFromServer(doc(store, 'trips', 'hoi-an'))).get('userId'), 'demo-editor');
  assert.equal((await getDocFromServer(doc(store, 'tripMembers', 'hoi-an', 'members', accounts.traveler.uid))).get('role'), 'EDITOR');
  assert.equal((await getDocFromServer(doc(store, 'userTrips', accounts.traveler.uid, 'trips', 'hoi-an'))).get('tripId'), 'hoi-an');
  const mobileExpense = await getDocFromServer(doc(store,'expenses','lunch'));
  assert.equal(mobileExpense.get('amount'),195000);
  assert.equal(mobileExpense.get('currency'),'VND');
  assert.equal(mobileExpense.get('activityId'),'bridge');
  assert.equal(mobileExpense.get('userId'),accounts.traveler.uid);
  const localExpenseId = 'expense-from-mobile-' + randomUUID();
  await setDoc(doc(store,'expenses',localExpenseId),{
    id:localExpenseId,tripId:'hoi-an',userId:accounts.traveler.uid,activityId:null,
    description:'Khoản chi mới của Android',category:'Food',amount:50000,currency:'VND',date:Date.UTC(2026,11,28)
  });
  const importedExpense = (await call(admin,'finance?tripId=hoi-an')).rows.find(item => item.id === localExpenseId);
  assert.equal(importedExpense.amount,50000);
  assert.equal((await call(admin,'users/' + accounts.traveler.uid + '/personal-expenses')).rows.some(row => row.id === 'private'),true);
  assert.equal((await call(admin,'users/' + accounts.traveler.uid + '/personal-expenses')).rows.some(row => row.id === localExpenseId),false);
  const review = (await call(admin,'reviews?destinationId=chua-cau')).rows.find(item => item.id === 'review-qa');
  const hide = {destinationId:'chua-cau',status:'hidden',reason:'Kiểm duyệt dữ liệu kiểm thử',revision:review.revision};
  await call(support,'reviews/review-qa',403,'PATCH',hide);
  await call(admin,'reviews/review-qa',200,'PATCH',hide);
  const hidden = (await call(admin,'reviews?destinationId=chua-cau')).rows.find(item => item.id === 'review-qa');
  assert.equal(hidden.status,'hidden');
  const ownReview = doc(store,'user_reviews',accounts.traveler.uid,'items','review-qa');
  const publicReview = doc(store,'reviews','chua-cau','items','review-qa');
  const originalReview = await getDocFromServer(ownReview);
  assert.equal(originalReview.get('moderationStatus'),'hidden');
  assert.equal((await call(admin,'places/chua-cau')).reviewCount,0);
  const forged = writeBatch(store);
  forged.set(ownReview,{...originalReview.data(),moderationStatus:'visible'});
  forged.set(publicReview,{...originalReview.data(),moderationStatus:'visible'});
  await assert.rejects(forged.commit(),{code:'permission-denied'});
  await call(admin,'reviews/review-qa',409,'PATCH',hide);
  await call(admin,'reviews/review-qa',200,'PATCH',{...hide,revision:hidden.revision,status:'visible'});
  assert.equal((await call(admin,'places/chua-cau')).reviewCount,1);
  const mobileNotice = await getDocFromServer(doc(store,'notifications',accounts.traveler.uid,'items',sent[0].id));
  assert.equal(mobileNotice.get('message'),draft.message);
  assert.equal(mobileNotice.get('isRead'),false);
  await assert.rejects(getDocFromServer(doc(store,'adminNotificationRequests',draft.requestId)),{code:'permission-denied'});
  await assert.rejects(getDocFromServer(doc(store,'adminRoles',accounts.admin.uid)), { code:'permission-denied' });
} finally { await deleteApp(mobile); }
console.log('Smoke test Admin API + Auth/Firestore Emulator hoàn thành.');
