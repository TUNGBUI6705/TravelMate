import http from 'node:http';
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { adminService } from './admin-service.mjs';
import { AdminError, identifier } from './contracts.mjs';

const projectId = process.env.ADMIN_PROJECT_ID || 'demo-travelmate';
const local = projectId.startsWith('demo-');
if (local && (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST)) {
  throw new Error('Chế độ demo cần cả Firestore và Auth Emulator.');
}
if (local && [process.env.FIRESTORE_EMULATOR_HOST, process.env.FIREBASE_AUTH_EMULATOR_HOST].some(host => !/^(127\.0\.0\.1|localhost):\d+$/.test(host))) {
  throw new Error('Emulator demo phải chạy trên máy cục bộ.');
}
if (!local && (process.env.ADMIN_ENABLE_LIVE !== 'true' || process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST)) {
  throw new Error('Backend từ xa cần được bật rõ ràng và dùng cấu hình riêng.');
}
const app = initializeApp(local ? { projectId } : { projectId, credential: applicationDefault() });
const service = adminService(getFirestore(app), getAuth(app));

async function payload(request) {
  if (!request.headers['content-type']?.startsWith('application/json')) throw new AdminError(415, 'Cần dữ liệu JSON.');
  let value = '';
  for await (const part of request) {
    value += part;
    if (value.length > 32768) throw new AdminError(413, 'Dữ liệu gửi quá lớn.');
  }
  try {
    const data = JSON.parse(value);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
    return data;
  } catch { throw new AdminError(400, 'Dữ liệu JSON không hợp lệ.'); }
}

http.createServer(async (request, response) => {
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    const url = new URL(request.url, 'http://localhost');
    const [, api, resource, rawId, rawSection, extra] = url.pathname.split('/');
    if (api !== 'api' || !resource || extra) throw new AdminError(404, 'Không tìm thấy chức năng.');
    const authorization = request.headers.authorization || '';
    if (!authorization.startsWith('Bearer ')) throw new AdminError(401, 'Bạn cần đăng nhập.');
    const actor = await service.session(authorization.slice(7));
    const id = rawId ? identifier(decodeURIComponent(rawId)) : null;
    const section = rawSection ? identifier(decodeURIComponent(rawSection)) : null;
    let result;
    if (request.method === 'GET' && resource === 'trips' && id && section) result = await service.tripSection(actor, id, section, url.searchParams);
    else if (request.method === 'GET' && resource === 'users' && id && section) result = await service.userSection(actor, id, section, url.searchParams);
    else if (request.method === 'PATCH' && resource === 'trips' && id && section) result = await service.updateTripSection(actor, id, section, await payload(request));
    else if (request.method === 'GET' && !section) result = await service.read(actor, resource, id, url.searchParams);
    else if (!section && (request.method === 'PATCH' ||
      (request.method === 'POST' && ['places', 'notifications'].includes(resource) && !id))) {
      result = await service.write(actor, resource, id, await payload(request));
    } else throw new AdminError(405, 'Phương thức chưa được hỗ trợ.');
    response.end(JSON.stringify(result));
  } catch (error) {
    const status = error instanceof AdminError ? error.status : 500;
    response.statusCode = status;
    if (status === 500) console.error('Admin API failed:', error.code || error.name);
    response.end(JSON.stringify({ message: status === 500 ? 'Máy chủ chưa xử lý được yêu cầu.' : error.message }));
  }
}).listen(Number(process.env.PORT) || 8790, process.env.ADMIN_BIND || '127.0.0.1', () => console.log('TravelMate Admin API ready'));
