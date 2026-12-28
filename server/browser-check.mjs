import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { accounts, demoPassword } from './demo-emulator.mjs';
const profile = await mkdtemp(resolve(tmpdir(),'edge-travelmate-'));
const shots = resolve(process.env.ADMIN_SCREENSHOT_DIR || '../');
await mkdir(shots,{recursive:true});
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--mode', 'emulator', '--port','5178','--strictPort'], { stdio:'ignore' });
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ['--headless=new','--disable-gpu','--no-first-run','--remote-debugging-port=9227','--user-data-dir=' + profile,'about:blank'], { stdio:'ignore' });
let socket;
async function until(fn, label) {
  for (let i=0; i<120; i++) {
    const value = await fn().catch(() => null);
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve,250));
  }
  throw new Error('Timed out: ' + label);
}
try {
  await until(async () => (await fetch('http://127.0.0.1:5178')).ok, 'Vite');
  const tab = await until(async () => (await (await fetch('http://127.0.0.1:9227/json')).json()).find(item => item.type === 'page'), 'Edge');
  socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve,reject) => { socket.addEventListener('open',resolve,{once:true}); socket.addEventListener('error',reject,{once:true}); });
  let seq = 0;
  const waiters = new Map();
  socket.addEventListener('message', event => {
    const msg = JSON.parse(event.data);
    const pending = waiters.get(msg.id);
    if (pending) {
      waiters.delete(msg.id);
      if (msg.error) pending.reject(new Error(msg.error.message)); else pending.resolve(msg.result);
    }
  });
  const command = (method, params = {}) => new Promise((resolve,reject) => {
    const id = ++seq; waiters.set(id,{resolve,reject}); socket.send(JSON.stringify({id,method,params}));
  });
  const evaluate = async expression => {
    const out = await command('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if (out.exceptionDetails) throw new Error('Browser evaluation failed');
    return out.result.value;
  };
  const visible = text => until(() => evaluate('document.body.innerText.includes(' + JSON.stringify(text) + ')'), text);
  const resize = (width,height,mobile=false) => command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile});
  const snapshot = async name => writeFile(resolve(shots, name), Buffer.from((await command('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await resize(1440,920);
  await command('Page.navigate',{url:'http://127.0.0.1:5178/dashboard?from=2026-12-28&to=2026-12-28&currency=VND'});
  await visible('Đăng nhập quản trị');
  await evaluate(`document.querySelector('input[name="email"]').value=${JSON.stringify(accounts.admin.email)};
    document.querySelector('input[name="password"]').value=${JSON.stringify(demoPassword)};
    document.querySelector('form').requestSubmit(); true`);
  await visible('Vận hành TravelMate');
  await visible('Chuyến được tạo theo thời gian');
  assert.equal(await evaluate(`import('/src/app/admin/api.js').then(({ getAdminAuth }) => {
    const auth = getAdminAuth();
    return Boolean(auth.currentUser) && auth === getAdminAuth();
  })`), true);
  await snapshot('web-admin-dashboard.png');
  await evaluate('document.querySelector(\'a[href^="/reports?"]\').click(); true');
  await visible('Tải CSV');
  await visible('Phân bố điểm đánh giá hiển thị');
  assert.equal(await evaluate('Boolean(document.querySelector(".line-plot") && document.querySelector(".chart-bars"))'), true);
  await snapshot('web-admin-reports.png');
  await evaluate('[...document.querySelectorAll("button")].find(button => button.textContent.trim() === "7 ngày").click(); true');
  await until(() => evaluate(`(() => {
    const params = new URLSearchParams(location.search);
    return params.get('currency') === 'VND' && Date.parse(params.get('to')) - Date.parse(params.get('from')) === 6 * 86400000;
  })()`), '7-day report with existing currency');
  await evaluate(`const form = document.querySelector('.report-filters');
    form.elements.status.value = 'upcoming'; form.requestSubmit(); true`);
  await until(() => evaluate(`(() => {
    const params = new URLSearchParams(location.search);
    return params.get('status') === 'upcoming' && params.get('currency') === 'VND';
  })()`), 'report filter submission');
  await evaluate('document.querySelector(\'a[href="/places"]\').click(); true');
  await visible('Chùa Cầu Hội An');
  await until(() => evaluate('Boolean(document.querySelector(\'img[alt="Chùa Cầu Hội An"]\')?.naturalWidth)'), 'place thumbnail');
  await snapshot('web-admin-places.png');
  await evaluate('document.querySelector(\'a[href="/trips"]\').click(); true');
  await visible('Cuối tuần ở Hội An');
  await evaluate('document.querySelector(\'a[href="/trips/hoi-an"]\').click(); true');
  await visible('Số ngày có trong lịch trình');
  await evaluate('document.querySelector(\'a[href$="?tab=map"]\').click(); true');
  await visible('Chưa có tọa độ');
  await visible('Tính tuyến ô tô');
  assert.equal(await evaluate('document.querySelectorAll(".leaflet-marker-icon").length'),1);
  await snapshot('web-admin-trip-map.png');
  await evaluate('document.querySelector(\'a[href*="?tab=media"]\').click(); true');
  await visible('Buổi sáng ở phố cổ');
  await until(() => evaluate('Boolean(document.querySelector(\'img[alt="Buổi sáng ở phố cổ"]\')?.naturalWidth)'), 'trip image');
  await snapshot('web-admin-trip-photos.png');
  await evaluate('document.querySelector(\'a[href$="?tab=itinerary"]\').click(); true');
  await visible('Giờ cố định');
  await snapshot('web-admin-trip.png');
  await evaluate('[...document.querySelectorAll("button")].find(button => button.innerText === "Sửa hoạt động").click(); true');
  await visible('Giờ bắt đầu');
  assert.equal(await evaluate('document.querySelector(\'input[name="time"]\').readOnly'), true);
  await snapshot('web-admin-trip-editor.png');
  await evaluate('[...document.querySelectorAll("button")].find(button => button.innerText === "Hủy").click(); true');
  await evaluate('[...document.querySelectorAll("button")].find(button => button.innerText === "Thêm hoạt động").click(); true');
  await visible('Loại giờ');
  await snapshot('web-admin-add-activity.png');
  await evaluate('[...document.querySelectorAll("button")].find(button => button.innerText === "Hủy").click(); true');
  await evaluate('[...document.querySelectorAll("button")].find(button => button.innerText === "Gỡ hoạt động").click(); true');
  await visible('Nhập mã bản ghi để xác nhận');
  await evaluate('[...document.querySelectorAll("button")].find(button => button.innerText === "Hủy").click(); true');
  await evaluate('document.querySelector(\'a[href$="?tab=stays"]\').click(); true');
  await visible('Chỗ ở ven sông');
  await evaluate('[...document.querySelectorAll("button")].find(button => button.innerText === "Sửa ghi chú").click(); true');
  await visible('Ghi chú shortlist');
  await evaluate('[...document.querySelectorAll("button")].find(button => button.innerText === "Hủy").click(); true');
  await evaluate('[...document.querySelectorAll("button")].find(button => button.innerText === "Bỏ phương án").click(); true');
  await visible('Nhập mã bản ghi để xác nhận');
  await evaluate('[...document.querySelectorAll("button")].find(button => button.innerText === "Hủy").click(); true');
  await evaluate('document.querySelector(\'a[href*="?tab=finance"]\').click(); true');
  await visible('Ăn trưa · số tiền đã đối soát');
  await evaluate('[...document.querySelectorAll("button")].find(button => button.innerText === "Điều chỉnh").click(); true');
  await visible('Xác nhận điều chỉnh');
  await snapshot('web-admin-expense-edit.png');
  await command('Page.navigate',{url:'http://127.0.0.1:5178/notifications?uid=demo-member'});
  await visible('Soạn thông báo');
  await evaluate('[...document.querySelectorAll("button")].find(button => button.innerText === "Soạn thông báo").click(); true');
  await visible('Lý do gửi');
  await evaluate(`document.querySelector('input[name="title"]').value='Nhắc hỗ trợ QA';
    document.querySelector('textarea[name="message"]').value='Lịch trình vừa được cập nhật.';
    document.querySelector('input[name="reason"]').value='Kiểm tra quy trình gửi thông báo';
    document.querySelector('input[name="reason"]').form.requestSubmit(); true`);
  await visible('Xem trước thông báo');
  await snapshot('web-admin-notification-preview.png');
  await evaluate(`document.querySelector('input[name="confirm"]').value='demo-member';
    document.querySelector('input[name="confirm"]').form.requestSubmit(); true`);
  await visible('Đã ghi thông báo vào hộp thư');
  await visible('Nhắc hỗ trợ QA');
  await resize(390,844,true);
  assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'), true);
  await snapshot('web-admin-mobile.png');
  await evaluate('document.querySelector(\'button[aria-label="Đăng xuất"]\').click(); true');
  await visible('Đăng nhập quản trị');
  console.log('Edge: dashboard, chuyến đi, lịch trình và bố cục 390 px đạt.');
} finally {
  socket?.close(); edge.kill(); vite.kill();
}
