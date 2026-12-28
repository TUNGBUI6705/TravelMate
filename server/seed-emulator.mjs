import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { accounts, demoPassword, demoProject, requireDemo } from './demo-emulator.mjs';

requireDemo();
const app = initializeApp({ projectId: demoProject });
const db = getFirestore(app);
const auth = getAuth(app);
const batch = db.batch();
for (const person of Object.values(accounts)) {
  try { await auth.getUser(person.uid); }
  catch (error) {
    if (error.code !== 'auth/user-not-found') throw error;
    await auth.createUser({ uid: person.uid, email: person.email, password: demoPassword, emailVerified: true });
  }
  batch.set(db.doc('users/' + person.uid), { uid: person.uid, fullName: person.name, isBlocked: false, email: person.email });
  if (person.role) batch.set(db.doc('adminRoles/' + person.uid), { role: person.role, enabled: true });
}
const uid = accounts.traveler.uid;
const stamp = Date.UTC(2026, 11, 28);
const image = '/travelmate-hoi-an.jpg';
batch.set(db.doc('destinations/chua-cau'), { id:'chua-cau', name:'Chùa Cầu', province:'Quảng Nam', location:'Phố cổ Hội An',
  country:'Việt Nam', latitude:15.877, longitude:108.326, categoryTags:['CULTURE','HISTORY'], rating:5, reviewCount:1,
  catalogStatus:'published', coverImage:image, imageUrls:[image] });
batch.set(db.doc('trips/hoi-an'), { id:'hoi-an', name:'Cuối tuần ở Hội An', userId:uid, status:'upcoming', destination:'Hội An',
  destinationId:'chua-cau', destinationProvince:'Quảng Nam', coverImageUrl:image, createdAt:stamp,
  startDate:stamp, endDate:stamp + 86400000, budgetAmount:3000000, currency:'VND',
  itinerary:[{ dayNumber:1, date:stamp, activities:[
    { id:'bridge', title:'Chùa Cầu', location:'Phố cổ Hội An', time:'08:00', timeFixed:true, latitude:15.877, longitude:108.326, imageUrl:image },
    { id:'river', title:'Dạo sông Hoài', time:'16:30', timeFixed:false }
  ] }] });
batch.set(db.doc('tripMembers/hoi-an/members/' + uid), { tripId:'hoi-an', userId:uid, userName:'Khách QA', status:'JOINED', role:'OWNER' });
batch.set(db.doc('userTrips/' + uid + '/trips/hoi-an'), { tripId:'hoi-an' });
batch.set(db.doc('users/demo-editor'), { uid:'demo-editor', fullName:'Thành viên QA', isBlocked:false });
batch.set(db.doc('tripMembers/hoi-an/members/demo-editor'), {
  tripId:'hoi-an', userId:'demo-editor', userName:'Thành viên QA', status:'JOINED', role:'VIEWER'
});
batch.set(db.doc('userTrips/demo-editor/trips/hoi-an'), { tripId:'hoi-an' });
batch.set(db.doc('users/demo-helper'), { uid:'demo-helper', fullName:'Người xem QA', isBlocked:false });
batch.set(db.doc('tripMembers/hoi-an/members/demo-helper'), {
  tripId:'hoi-an', userId:'demo-helper', userName:'Người xem QA', status:'JOINED', role:'VIEWER'
});
batch.set(db.doc('userTrips/demo-helper/trips/hoi-an'), { tripId:'hoi-an' });
batch.set(db.doc('adminSupportGrants/' + accounts.support.uid + '/trips/hoi-an'), { enabled:true });
batch.set(db.doc('adminSupportGrants/' + accounts.support.uid + '/users/' + uid), { enabled:true });
const review = { id:'review-qa', destinationId:'chua-cau', userId:uid, userName:'Khách QA',
  destinationName:'Chùa Cầu', comment:'Một điểm dừng đáng nhớ ở Hội An.', rating:5, createdAt:stamp };
batch.set(db.doc('reviews/chua-cau/items/review-qa'), review);
batch.set(db.doc('user_reviews/' + uid + '/items/review-qa'), review);
batch.set(db.doc('expenses/lunch'), { id:'lunch', tripId:'hoi-an', userId:uid, activityId:'bridge',
  description:'Ăn trưa', amount:180000, currency:'VND', date:stamp });
batch.set(db.doc('expenses/ticket'), { id:'ticket', tripId:'hoi-an', userId:uid, description:'Vé tham quan', amount:7.5, currency:'USD', date:stamp });
batch.set(db.doc('expenses/private'), { id:'private', tripId:'global', userId:uid, description:'Khoản cá nhân', amount:80000, currency:'VND' });
batch.set(db.doc('trips/hoi-an/stays/stay-qa'), { tripId:'hoi-an', placeName:'Chỗ ở ven sông', status:'shortlist', currency:'VND', totalPrice:890000, guests:2, rooms:1,
  latitude:15.881, longitude:108.33, createdAt:stamp });
batch.set(db.doc('trips/hoi-an/stays/stay-qa-temp'), { tripId:'hoi-an', placeName:'Phương án thử', status:'shortlist', currency:'VND', totalPrice:500000 });
batch.set(db.doc('trips/hoi-an/stays/stay-referenced'), {
  tripId:'hoi-an', placeName:'Chỗ ở đã liên kết', status:'shortlist', currency:'VND', addToExpenses:true
});
batch.set(db.doc('trips/hoi-an/photos/photo-qa'), { caption:'Buổi sáng ở phố cổ', state:'READY', createdAt:stamp, thumbnailUrl:image, url:image });
batch.set(db.doc('tripLogs/hoi-an/logs/log-qa'), { action:'Đã tạo chuyến đi', userName:'Khách QA', timestamp:stamp });
batch.set(db.doc('notifications/' + uid + '/items/notice-qa'), { title:'Chuyến đi sắp tới', isRead:false, type:'trip_start', timestamp:stamp });
await batch.commit();
console.log('Đã nạp dữ liệu minh họa vào demo-travelmate trên localhost.');
