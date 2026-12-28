import { useEffect, useState } from 'react';
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useParams, useSearchParams } from 'react-router';
import { signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { ArrowLeft, ArrowRight, ArrowUpRight, Compass, ChartNoAxesCombined, Users, MapPin, MessagesSquare, Luggage,
  Wallet, Images, Bell, Activity, Settings, ShieldCheck, LogOut, Menu, Search, RefreshCw, Plus } from 'lucide-react';
import { adminApi, getAdminAuth } from './api';
import { observeAdminSession } from './adminSession';
import { useResource } from './useAdminResource';
import { Gallery, MediaImage, OperationsMap } from './OperationsMap';
import { Analytics } from './Analytics';

const fmt = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium' });
const showDate = value => typeof value === 'number' && Math.abs(value) < 8.64e15 && value > 0 ? dateFormat.format(value) : '—';
const status = {
  active: 'Đang hoạt động', blocked: 'Đã khóa', upcoming: 'Sắp khởi hành', ongoing: 'Đang diễn ra',
  completed: 'Đã kết thúc', cancelled: 'Đã hủy', deleting: 'Đang dọn dữ liệu',
  READY: 'Sẵn sàng', DELETE_PENDING: 'Chờ dọn', shortlist: 'Đã lưu', booked: 'Người dùng đánh dấu đã đặt',
  read: 'Đã đọc', unread: 'Chưa đọc', JOINED: 'Đã tham gia', INVITED: 'Đã mời', LEFT: 'Đã rời',
  published:'Đã xuất bản', archived:'Lưu trữ', hidden:'Đã ẩn', visible:'Đang hiển thị', UPLOADING:'Đang tải',
  thresholdNotified:'Đã cảnh báo', thresholdPending:'Chưa có cảnh báo'
};
const roles = { systemAdmin: 'Quản trị hệ thống', contentModerator: 'Kiểm duyệt nội dung', supportReadOnly: 'Hỗ trợ', analyst: 'Phân tích' };
const groups = [
  { title: 'Quản trị', entries: [
    ['dashboard', 'Tổng quan', Compass], ['reports', 'Báo cáo', ChartNoAxesCombined], ['users', 'Người dùng', Users], ['places', 'Điểm đến', MapPin],
    ['reviews', 'Đánh giá', MessagesSquare], ['trips', 'Chuyến đi', Luggage], ['stays', 'Lưu trú', MapPin]
  ] },
  { title: 'Vận hành', entries: [
    ['finance', 'Chi tiêu', Wallet], ['media', 'Ảnh chuyến đi', Images], ['notifications', 'Thông báo', Bell],
    ['operations', 'Trạng thái dịch vụ', Activity], ['audit', 'Nhật ký quản trị', ShieldCheck], ['settings', 'Cài đặt', Settings]
  ] }
];

function Loading() { return <div className="panel feedback" role="status">Đang tải dữ liệu…</div>; }
function Feedback({ children, error = false }) { return <div className={'panel feedback' + (error ? ' error' : '')} role={error ? 'alert' : 'status'}>{children}</div>; }
function Badge({ value }) { return <span className={'badge ' + (['blocked','deleting','DELETE_PENDING'].includes(value) ? 'warning' : '')}>{status[value] || value || 'Chưa rõ'}</span>; }
function PageTitle({ title, description, children }) {
  return <header className="page-title"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{children}</header>;
}
function Brand() { return <div className="brand"><span><Compass size={22}/></span><div>TravelMate<small>Quản trị</small></div></div>; }

function SignIn({ denied }) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    const values = new FormData(event.currentTarget);
    try { await signInWithEmailAndPassword(getAdminAuth(), values.get('email'), values.get('password')); }
    catch { setMessage('Không đăng nhập được. Kiểm tra email, mật khẩu hoặc cấu hình môi trường.'); }
    finally { setBusy(false); }
  }
  return <main className="signin"><div className="signin-image"/><section className="signin-content">
    <Brand/><h1>Đăng nhập quản trị</h1>
    <p>Xem và quản lý dữ liệu TravelMate theo quyền được cấp.</p>
    {(denied || message) && <Feedback error>{message || denied}</Feedback>}
    {denied ? <button className="primary" onClick={() => signOut(getAdminAuth())}>Đổi tài khoản</button> :
      <form onSubmit={submit}>
        <label>Email<input name="email" type="email" autoComplete="username" required/></label>
        <label>Mật khẩu<input name="password" type="password" autoComplete="current-password" required/></label>
        <button className="primary" disabled={busy}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}<ArrowRight size={17}/></button>
      </form>}
  </section></main>;
}

function Shell({ actor }) {
  const [menu, setMenu] = useState(false);
  const available = resource => resource === 'dashboard' || actor.rights.includes(resource);
  return <div className="shell">
    <aside className={menu ? 'sidebar visible' : 'sidebar'}>
      <Brand/>
      {groups.map(group => {
        const links = group.entries.filter(([id]) => available(id));
        return links.length > 0 && <nav key={group.title} aria-label={group.title}><h2>{group.title}</h2>
          {links.map(([id, label, Icon]) => <NavLink key={id} onClick={() => setMenu(false)} to={'/' + id}><Icon size={18}/>{label}</NavLink>)}
        </nav>;
      })}
    </aside>
    <div className="work"><header className="topbar">
      <button className="icon compact" aria-label="Mở điều hướng" aria-expanded={menu} onClick={() => setMenu(!menu)}><Menu size={22}/></button>
      <div className="account"><div><strong>{actor.name}</strong><small>{roles[actor.role]}</small></div>
        <button className="icon" aria-label="Đăng xuất" onClick={() => signOut(getAdminAuth())}><LogOut size={19}/></button>
      </div>
    </header>
    <main className="content">
      <Routes>
        <Route path="/dashboard" element={<Analytics overview available={available}/>}/>
        {groups.flatMap(group => group.entries).filter(([id]) => id !== 'dashboard' && available(id)).map(([id]) =>
          <Route key={id} path={'/' + id} element={
            id === 'reports' ? <Analytics available={available}/> :
            id === 'operations' ? <Operations/> : id === 'settings' ? <SettingsPage editable={available('writeSettings')}/> :
              <CollectionPage key={id} resource={id} available={available} editable={
                (id === 'places' && available('writePlaces')) ||
                (id === 'finance' && available('writeFinance')) ||
                (id === 'notifications' && available('sendNotifications'))
              }/>
          }/>)}
        {available('users') && <Route path="/users/:id" element={<UserDetail editable={available('writeUsers')} notifications={available('notifications')}
          finance={available('finance')}/>}/>}
        {available('places') && <Route path="/places/:id" element={<PlaceDetail editable={available('writePlaces')}/>}/>}
        {available('trips') && <Route path="/trips/:id" element={<TripDetail available={available}/>}/>}
        <Route path="*" element={<Navigate to="/dashboard" replace/>}/>
      </Routes>
    </main></div>
  </div>;
}

const options = {
  users: { title:'Người dùng', columns: [['name','Tên'],['id','UID'],['status','Trạng thái']], detail:true },
  places: { title:'Điểm đến', columns: [['name','Điểm đến'],['province','Tỉnh / Thành phố'],['location','Địa chỉ'],['reviewCount','Lượt đánh giá'],['status','Xuất bản']], detail:true },
  trips: { title:'Chuyến đi', columns: [['name','Tên chuyến'],['destination','Điểm đến'],['startDate','Bắt đầu'],['endDate','Kết thúc'],['status','Trạng thái']], detail:true },
  reviews: { title:'Đánh giá', scope:'destinationId', hint:'Mã điểm đến', columns:[['name','Tác giả'],['rating','Điểm'],['comment','Nội dung'],['status','Hiển thị'],['date','Ngày gửi']] },
  finance: { title:'Chi tiêu chuyến', scope:'tripId', hint:'Mã chuyến', columns:[['name','Khoản chi'],['category','Hạng mục'],['amount','Số tiền'],['date','Ngày']] },
  media: { title:'Ảnh chuyến đi', scope:'tripId', hint:'Mã chuyến', columns:[['name','Ảnh'],['id','Mã ảnh'],['status','Trạng thái'],['date','Ngày']] },
  notifications: { title:'Thông báo', scope:'uid', hint:'UID tài khoản', columns:[['name','Tiêu đề'],['message','Nội dung'],['status','Trạng thái'],['date','Ngày']] },
  audit: { title:'Nhật ký quản trị', columns:[['name','Hành động'],['target','Đối tượng'],['actor','Người thao tác'],['date','Thời điểm']] },
  members: { title:'Thành viên', columns:[['name','Tên'],['role','Vai trò'],['status','Trạng thái'],['date','Ngày tham gia']] },
  stays: { title:'Lưu trú', scope:'tripId', hint:'Mã chuyến', columns:[['name','Chỗ ở'],['location','Địa chỉ'],['startDate','Nhận phòng'],['endDate','Trả phòng'],['price','Giá tham khảo'],['status','Trạng thái']] },
  logs: { title:'Nhật ký chuyến', columns:[['name','Hành động'],['user','Người thực hiện'],['date','Thời điểm']] }
};

function Table({ columns, rows, link, action, visual = false }) {
  if (!rows.length) return <Feedback>Không có dữ liệu trong phạm vi này.</Feedback>;
  return <div className="panel table-wrap"><table>
    <thead><tr>{columns.map(([key,label]) => <th key={key} scope="col">{label}</th>)}{(link || action) && <th scope="col">Thao tác</th>}</tr></thead>
    <tbody>{rows.map(row => <tr key={row.id}>{columns.map(([key]) => <td key={key}>
      {key === 'status' ? <Badge value={row[key]}/> : ['date','startDate','endDate'].includes(key) ? showDate(row[key]) :
        ['amount','price'].includes(key) ? row[key] == null ? '—' : fmt.format(row[key]) + ' ' + row.currency :
        key === 'name' && (visual || row.image) ? <span className="table-media"><MediaImage src={row.image} label={row.name}/><strong>{row.name}</strong></span> :
        row[key] ?? '—'}</td>)}{(link || action) && <td>{link ? <Link className="row-link" to={link(row.id)}>Mở <ArrowUpRight size={15}/></Link> : action(row)}</td>}</tr>)}</tbody>
  </table></div>;
}

function CollectionPage({ resource, editable, fixedTrip, embedded = false, available = () => false, onCover }) {
  const config = options[resource];
  const [query, setQuery] = useSearchParams();
  const currentScope = fixedTrip || (config.scope ? query.get(config.scope) : '');
  const [editing, setEditing] = useState(false);
  const [expense, setExpense] = useState(null);
  const [noticeFor, setNoticeFor] = useState(null);
  const [sentFor, setSentFor] = useState(null);
  const [revision, setRevision] = useState(0);
  const [filter, setFilter] = useState('');
  const [review, setReview] = useState(null);
  const [coverSelection,setCoverSelection] = useState(null);
  const [scopeSearch,setScopeSearch] = useState('');
  const [mapSelection,setMapSelection] = useState(null);
  const serverSearch = ['places','trips','reviews','users'].includes(resource);
  const mode = query.get('view') || (resource === 'media' ? 'gallery' : 'table');
  const lookup = { destinationId:'places',tripId:'trips',uid:'users' }[config.scope];
  const selectScope = useResource(scopeSearch && lookup && available(lookup) ? lookup + '?' + new URLSearchParams({q:scopeSearch,limit:'8'}) : null);
  const requestParams = new URLSearchParams(query);
  if (fixedTrip && config.scope) requestParams.set(config.scope, fixedTrip);
  const batch = useResource(!config.scope || currentScope ? resource + '?' + requestParams : null, revision);
  const result = !batch.error && batch.value;
  const rows = result?.rows.filter(row => serverSearch || !filter.trim() || Object.values(row).some(x =>
    ['number','string'].includes(typeof x) && String(x).toLocaleLowerCase('vi-VN').includes(filter.trim().toLocaleLowerCase('vi-VN'))));
  return <>
    {!embedded && <PageTitle title={config.title} description="Dữ liệu máy chủ · phân trang theo bản ghi">
      {editable && resource === 'places' && <button className="primary" onClick={() => setEditing(!editing)}><Plus size={16}/> Tạo điểm đến</button>}
      {editable && resource === 'notifications' && currentScope && <button className="primary" onClick={() => setNoticeFor(currentScope)}>
        <Plus size={16}/> Soạn thông báo
      </button>}
    </PageTitle>}
    {editing && <PlaceEditor onSave={() => { setEditing(false); setRevision(revision + 1); }} onCancel={() => setEditing(false)}/>}
    {expense?.tripId === currentScope && <ExpenseEditor key={expense.row.id} tripId={currentScope} row={expense.row}
      onCancel={() => setExpense(null)} onSave={() => { setExpense(null); setRevision(value => value + 1); }}/>}
    {noticeFor && noticeFor === currentScope && <NoticeComposer key={noticeFor} uid={noticeFor}
      onCancel={() => setNoticeFor(null)} onSent={() => {
        setSentFor(noticeFor);
        setNoticeFor(null);
        setQuery({ uid:noticeFor });
        setRevision(value => value + 1);
      }}/>}
    {sentFor && sentFor === currentScope && <Feedback>Đã ghi thông báo vào hộp thư trong ứng dụng của người nhận.</Feedback>}
    {coverSelection && <FormAction label="Đặt làm ảnh bìa" onCancel={() => setCoverSelection(null)}
      onSubmit={async values => { await onCover(coverSelection.id,values.get('reason')); setCoverSelection(null); setRevision(value => value+1); }}>
      <h2>{coverSelection.name}</h2><label>Lý do<input name="reason" required maxLength={240}/></label>
    </FormAction>}
    {review && <FormAction label={review.status === 'hidden' ? 'Khôi phục' : 'Ẩn đánh giá'} onCancel={() => setReview(null)}
      onSubmit={async values => {
        await adminApi('reviews/' + encodeURIComponent(review.id),{ method:'PATCH',data:{
          destinationId:currentScope, revision:review.revision, status:review.status === 'hidden' ? 'visible' : 'hidden',
          reason:values.get('reason')
        }});
        setReview(null); setRevision(value => value+1);
      }}><strong>{review.name} · {review.comment}</strong><label>Lý do<input name="reason" required maxLength={240}/></label></FormAction>}
    <div className="toolbar">
      {config.scope && !fixedTrip && <form onSubmit={e => {
        e.preventDefault(); setQuery({ [config.scope]: String(new FormData(e.currentTarget).get('scope')).trim() });
      }}><input key={currentScope} name="scope" defaultValue={currentScope || ''} placeholder={config.hint} aria-label={config.hint} required/>
        <button className="primary">Tra cứu</button></form>}
      {config.scope && !fixedTrip && available(lookup) && <form onSubmit={event => {
        event.preventDefault(); setScopeSearch(String(new FormData(event.currentTarget).get('entity')).trim());
      }}><input name="entity" aria-label="Tìm đối tượng theo tên" placeholder="Tìm theo tên"/><button className="secondary">Chọn đối tượng</button></form>}
      {serverSearch ? <form key={query.get('q') || ''} onSubmit={event => {
        event.preventDefault();
        const term = String(new FormData(event.currentTarget).get('q')).trim();
        setQuery(prev => { prev.delete('after'); if(term) prev.set('q',term); else prev.delete('q'); return prev; });
      }}><input name="q" aria-label="Tìm bản ghi trên máy chủ" defaultValue={query.get('q') || ''} placeholder="Tìm bản ghi"/><button className="secondary"><Search size={16}/> Tìm</button></form> :
        <label className="search"><Search size={18}/><input aria-label="Lọc trang đang xem" value={filter} onChange={e => setFilter(e.target.value)} placeholder="Lọc trang đang xem"/></label>}
      <button className="icon" aria-label="Tải lại" onClick={() => setRevision(revision + 1)}><RefreshCw size={17}/></button>
    </div>
    {scopeSearch && <div className="panel scope-results">
      {selectScope.loading ? <Loading/> : selectScope.error ? <Feedback error>{selectScope.error}</Feedback> :
        (selectScope.value?.rows || []).map(row => <button key={row.id} className="secondary" type="button" onClick={() => {
          setQuery({[config.scope]:row.id}); setScopeSearch(''); setReview(null);
        }}><MediaImage src={row.image} label={row.name}/>{row.name}</button>)}
      {selectScope.value?.rows.length === 0 && <span>Không tìm thấy đối tượng trong kết quả hiện tại.</span>}
    </div>}
    {['places','trips','reviews','media','stays'].includes(resource) && <div className="toolbar">
      <label>Kiểu hiển thị<select value={mode} onChange={event => setQuery(prev => { prev.set('view',event.target.value); return prev; })}>
        <option value="table">Bảng</option><option value="gallery">Lưới ảnh</option>
        {['places','stays'].includes(resource) && <option value="map">Bản đồ</option>}
      </select></label>
      {resource === 'places' && <><label>Ảnh<select value={query.get('image') || ''} onChange={event => {
        const value = event.target.value;
        setQuery(prev => { prev.delete('after'); if(value) prev.set('image',value); else prev.delete('image'); return prev; });
      }}><option value="">Tất cả</option><option value="present">Có ảnh</option><option value="missing">Thiếu ảnh</option></select></label>
      <label>Xuất bản<select value={query.get('status') || ''} onChange={event => {
        const value = event.target.value;
        setQuery(prev => { prev.delete('after'); if(value) prev.set('status',value); else prev.delete('status'); return prev; });
      }}><option value="">Tất cả</option><option value="published">Đã xuất bản</option><option value="archived">Đã lưu trữ</option></select></label></>}
    </div>}
    {result?.totals?.length > 0 && <div className="totals">{result.totals.map(item => <div key={item.currency} className="panel"><small>Đã chi · {item.currency}</small><strong>{fmt.format(item.amount)}</strong></div>)}</div>}
    {batch.loading ? <Loading/> : batch.error ? <Feedback error>{batch.error}</Feedback> :
      rows && mode === 'map' && ['places','stays'].includes(resource) ? <>
        <OperationsMap rows={rows} label={resource === 'places' ? 'Bản đồ điểm đến trên trang' : 'Bản đồ chỗ ở đã lưu'} allowTiles={resource === 'places'}
          selectedId={mapSelection} onSelect={setMapSelection}/>
        {resource === 'places' && mapSelection && rows.some(row => row.id === mapSelection) && <Link className="primary map-open" to={'/places/' + encodeURIComponent(mapSelection)}>Mở điểm đến đã chọn</Link>}
      </> : rows && mode === 'gallery' && rows.length > 0 ? <div className="gallery-section">
        <Gallery entries={rows.map(row => ({ ...row,caption:row.location || status[row.status] }))}/>
        {onCover && <div className="actions">{rows.filter(row => row.status === 'READY' && row.fullImage).map(row =>
          <button type="button" className="secondary" key={row.id} onClick={() => setCoverSelection(row)}>Dùng làm ảnh bìa · {row.name}</button>)}</div>}
        {(config.detail || resource === 'reviews' && available('moderateReviews')) && <Table columns={config.columns} rows={rows}
          link={config.detail ? id => '/' + resource + '/' + encodeURIComponent(id) : null}
          action={resource === 'reviews' ? row => <button className="secondary" onClick={() => setReview(row)}>Kiểm duyệt</button> : undefined}/>}
      </div> : rows ? <Table columns={config.columns} rows={rows} visual={['places','trips','media','stays'].includes(resource)}
        link={config.detail ? id => '/' + resource + '/' + encodeURIComponent(id) : null}
        action={editable && resource === 'finance' ? row => <button className="secondary" onClick={() => setExpense({ tripId:currentScope, row })}>
          Điều chỉnh
        </button> : resource === 'reviews' && available('moderateReviews') ? row => <button className="secondary" onClick={() => setReview(row)}>Kiểm duyệt</button> : null}/> :
      <Feedback>Nhập {config.hint.toLocaleLowerCase('vi-VN')} để tra cứu.</Feedback>}
    {result && <div className="pagination">
      {query.has('after') && <button className="secondary" onClick={() => setQuery(prev => { prev.delete('after'); return prev; })}>Trang đầu</button>}
      {result.next && <button className="secondary" onClick={() => setQuery(prev => { prev.set('after', result.next); return prev; })}>Trang tiếp <ArrowRight size={16}/></button>}
    </div>}
  </>;
}

function ExpenseEditor({ row, tripId, onSave, onCancel }) {
  return <FormAction onSubmit={async values => {
    const amountText = String(values.get('amount')).trim().replace(',', '.');
    if (!/^\d+(?:\.\d+)?$/.test(amountText)) throw new Error('Nhập số tiền hợp lệ, không dùng dấu phân cách hàng nghìn.');
    await adminApi('finance/' + encodeURIComponent(row.id), { method:'PATCH', data:{
      tripId, revision:row.revision, currency:row.currency, amount:Number(amountText),
      description:values.get('description'), reason:values.get('reason')
    } });
    onSave();
  }} onCancel={onCancel} label="Xác nhận điều chỉnh">
    <h2>Điều chỉnh khoản chi</h2>
    <p>Số tiền hiện tại <strong>{row.amount == null ? '—' : fmt.format(row.amount) + ' ' + row.currency}</strong></p>
    <label>Số tiền mới ({row.currency})<input inputMode="decimal" name="amount" defaultValue={row.amount ?? ''} required/></label>
    <label>Nội dung<textarea name="description" defaultValue={row.description} rows={2} maxLength={500}/></label>
    <label>Lý do điều chỉnh<input name="reason" required maxLength={240}/></label>
  </FormAction>;
}

function NoticeComposer({ uid, onCancel, onSent }) {
  const [draft, setDraft] = useState(null);
  const [preview, setPreview] = useState(false);
  if (preview) return <FormAction key="preview" label="Gửi thông báo" onCancel={onCancel} onSubmit={async values => {
    await adminApi('notifications', { method:'POST', data:{ ...draft, uid, confirm:values.get('confirm') } });
    onSent();
  }}>
    <h2>Xem trước thông báo</h2>
    <p>Người nhận · <strong>{uid}</strong></p>
    <div className="notice-preview"><strong>{draft.title}</strong><p>{draft.message}</p></div>
    <label>Nhập lại UID người nhận<input name="confirm" required maxLength={220} autoComplete="off"/></label>
    <button className="secondary" type="button" onClick={() => setPreview(false)}>Chỉnh nội dung</button>
  </FormAction>;
  return <FormAction key="draft" label="Xem trước" onCancel={onCancel} onSubmit={values => {
    const title = String(values.get('title')).trim();
    const message = String(values.get('message')).trim();
    const reason = String(values.get('reason')).trim();
    if (!title || !message || !reason) throw new Error('Nhập tiêu đề, nội dung và lý do.');
    if (!draft || draft.title !== title || draft.message !== message || draft.reason !== reason) {
      setDraft({ title, message, reason, requestId:crypto.randomUUID() });
    }
    setPreview(true);
  }}>
    <h2>Soạn thông báo</h2>
    <p>Người nhận · <strong>{uid}</strong></p>
    <label>Tiêu đề<input name="title" required maxLength={100} defaultValue={draft?.title}/></label>
    <label>Nội dung thông báo<textarea name="message" required maxLength={1000} rows={4} defaultValue={draft?.message}/></label>
    <label>Lý do gửi<input name="reason" required maxLength={240} defaultValue={draft?.reason}/></label>
  </FormAction>;
}

function FormAction({ onSubmit, children, onCancel, label = 'Lưu thay đổi' }) {
  const [state, setState] = useState({});
  return <form className="panel form" onSubmit={async event => {
    event.preventDefault(); setState({ busy: true });
    try { await onSubmit(new FormData(event.currentTarget)); setState({ saved: true }); }
    catch (error) { setState({ error: error.message }); }
  }}>{children}{state.error && <Feedback error>{state.error}</Feedback>}
    {state.saved && <p role="status">Đã lưu.</p>}
    <div className="actions"><button className="primary" disabled={state.busy}>{state.busy ? 'Đang lưu…' : label}</button>
      {onCancel && <button className="secondary" type="button" onClick={onCancel}>Hủy</button>}</div></form>;
}

const categories = ['BEACH','CULTURE','NATURE','FOOD','PHOTOGRAPHY','BUDGET','ADVENTURE','SHOPPING','NIGHTLIFE','HISTORY','RELAXATION'];
function PositionEditor({ record, required = false, allowTiles = false }) {
  const [position,setPosition] = useState([record?.latitude ?? '',record?.longitude ?? '']);
  const row = {id:'pin',name:record?.name || 'Vị trí đang chọn',
    latitude:position[0] === '' ? null : Number(position[0]), longitude:position[1] === '' ? null : Number(position[1])};
  return <>
    <div className="form-grid">
      <label>Vĩ độ<input name="latitude" type="number" step="any" min="-90" max="90" required={required}
        value={position[0]} onChange={event => setPosition([event.target.value,position[1]])}/></label>
      <label>Kinh độ<input name="longitude" type="number" step="any" min="-180" max="180" required={required}
        value={position[1]} onChange={event => setPosition([position[0],event.target.value])}/></label>
    </div>
    <details><summary>Đặt ghim trên bản đồ</summary>
      <OperationsMap rows={[row]} label="Chọn tọa độ" allowTiles={allowTiles}
        onPick={(lat,lng) => setPosition([lat.toFixed(6),lng.toFixed(6)])}/>
    </details>
  </>;
}

function PlaceEditor({ place, onSave, onCancel }) {
  const [cover,setCover] = useState(place?.coverImage || '');
  return <FormAction onCancel={onCancel} onSubmit={async values => {
    const data = Object.fromEntries(values);
    data.categoryTags = values.getAll('categoryTags');
    data.latitude = Number(data.latitude); data.longitude = Number(data.longitude);
    data.version = place?.version ?? null;
    data.imageUrls = String(values.get('imageUrls')).split(/\r?\n/).map(url => url.trim()).filter(Boolean);
    data.isPromoted = values.has('isPromoted');
    await adminApi(place ? 'places/' + encodeURIComponent(place.id) : 'places', { method: place ? 'PATCH' : 'POST', data });
    onSave();
  }}>
    <h2>{place ? 'Chỉnh sửa điểm đến' : 'Tạo điểm đến'}</h2>
    <div className="form-grid">{[['name','Tên điểm đến'],['location','Địa chỉ'],['province','Tỉnh / Thành phố'],['country','Quốc gia']].map(([name,label]) =>
      <label key={name}>{label}<input name={name} required={['name','location'].includes(name)} defaultValue={place?.[name] ?? ''}/></label>)}</div>
    <PositionEditor record={place} required allowTiles/>
    <div className="form-grid">
      <label>Trạng thái<select name="catalogStatus" defaultValue={place?.status || 'published'}>
        <option value="published">Đã xuất bản</option><option value="archived">Lưu trữ</option>
      </select></label>
      <label className="checkbox"><input type="checkbox" name="isPromoted" defaultChecked={place?.isPromoted}/> Điểm đến nổi bật</label>
    </div>
    <label>URL ảnh bìa<input name="coverImage" value={cover} onChange={event => setCover(event.target.value)}/></label>
    {cover && <MediaImage src={/^https:\/\//i.test(cover) || cover === '/travelmate-hoi-an.jpg' ? cover : ''} label="Xem trước ảnh bìa" className="editor-preview"/>}
    <label>Album ảnh · mỗi dòng một URL<textarea name="imageUrls" defaultValue={place?.imageUrls.join('\n') || ''} rows={3}/></label>
    <label>Giới thiệu<textarea name="description" rows={4} defaultValue={place?.description || ''}/></label>
    <fieldset><legend>Danh mục Android</legend><div className="checks">{categories.map(tag =>
      <label key={tag}><input type="checkbox" name="categoryTags" value={tag} defaultChecked={place?.categoryTags.includes(tag)}/>{tag}</label>)}</div></fieldset>
  </FormAction>;
}

function Back({ to }) { return <Link className="back" to={to}><ArrowLeft size={16}/> Quay lại danh sách</Link>; }
function PlaceDetail({ editable }) {
  const { id } = useParams();
  const [edit, setEdit] = useState(false);
  const [revision, setRevision] = useState(0);
  const data = useResource('places/' + encodeURIComponent(id), revision);
  if (data.loading) return <Loading/>;
  if (data.error) return <Feedback error>{data.error}</Feedback>;
  const place = data.value;
  return <><Back to="/places"/><PageTitle title={place.name} description={place.location}>
    {editable && <button className="primary" onClick={() => setEdit(!edit)}>Chỉnh sửa</button>}
  </PageTitle>{edit ? <PlaceEditor key={place.id} place={place} onCancel={() => setEdit(false)} onSave={() => { setEdit(false); setRevision(revision + 1); }}/> :
    <div className="detail-layout"><div className="panel detail-sheet">
      <MediaImage src={place.image} label={place.name} className="detail-cover" eager/>
      <p className="muted">{place.province} · {place.id} <Badge value={place.status}/></p>
      <h2>Thông tin điểm đến</h2><p>{place.description || 'Chưa có giới thiệu.'}</p>
      <p>{place.latitude != null && place.longitude != null ? place.latitude + ', ' + place.longitude : 'Chưa có tọa độ'} · {place.reviewCount ?? '—'} đánh giá</p>
      <p>{place.categoryTags.join(' · ')}</p><Link className="row-link" to={'/reviews?destinationId=' + encodeURIComponent(place.id)}>Xem đánh giá <ArrowUpRight size={16}/></Link>
      {place.imageUrls.length > 0 && <Gallery entries={place.imageUrls.map((url,index) => ({id:url,image:url,name:place.name + ' · Ảnh ' + (index+1)}))}/>}
    </div><OperationsMap rows={[place]} label="Vị trí điểm đến" allowTiles/></div>}</>;
}

const userSections = {
  wishlist:{ label:'Địa điểm đã lưu', columns:[['name','Địa điểm'],['location','Địa chỉ'],['province','Tỉnh / Thành phố']] },
  budgets:{ label:'Ngân sách cá nhân', columns:[['name','Tháng'],['amount','Hạn mức'],['threshold','Ngưỡng'],['status','Cảnh báo']] },
  'personal-expenses':{ label:'Chi tiêu cá nhân', columns:[['name','Khoản chi'],['category','Hạng mục'],['amount','Số tiền'],['date','Ngày']] }
};

function UserDetail({ editable, notifications, finance }) {
  const { id } = useParams();
  const [query,setQuery] = useSearchParams();
  const [confirm, setConfirm] = useState(false);
  const [revision, setRevision] = useState(0);
  const availableSections = finance ? Object.keys(userSections) : ['wishlist'];
  const tab = availableSections.includes(query.get('tab')) ? query.get('tab') : '';
  const data = useResource('users/' + encodeURIComponent(id), revision);
  const details = useResource(tab ? 'users/' + encodeURIComponent(id) + '/' + tab + '?' + query : null, revision);
  if (data.loading) return <Loading/>;
  if (data.error) return <Feedback error>{data.error}</Feedback>;
  const user = data.value;
  const blocked = user.status === 'blocked';
  return <><Back to="/users"/><PageTitle title={user.name} description={'UID · ' + user.id}>
    {editable && <button className="secondary" onClick={() => setConfirm(!confirm)}>{blocked ? 'Mở khóa hồ sơ' : 'Khóa hồ sơ Android'}</button>}
  </PageTitle><div className="panel detail-sheet"><div className="table-media"><MediaImage src={user.image} label={user.name}/><Badge value={user.status}/></div>
    <p>{user.emailRequired ? 'Áp dụng yêu cầu xác thực email' : 'Hồ sơ không có cờ yêu cầu xác thực email'}</p>
    {user.reason && <p>{user.reason}</p>}
    {notifications && <Link className="row-link" to={'/notifications?uid=' + encodeURIComponent(id)}>Thông báo của tài khoản</Link>}
  </div>{confirm && <FormAction label={blocked ? 'Xác nhận mở khóa' : 'Xác nhận khóa'} onCancel={() => setConfirm(false)} onSubmit={async values => {
    await adminApi('users/' + encodeURIComponent(id), { method:'PATCH', data:{ blocked: !blocked, reason: values.get('reason') } });
    setConfirm(false); setRevision(revision + 1);
  }}><label>Lý do<input name="reason" required maxLength={240}/></label></FormAction>}
    <nav className="tabs" aria-label="Nội dung hồ sơ">
      {availableSections.map(key => <Link key={key} className={tab === key ? 'selected' : ''} to={'?tab=' + key}>{userSections[key].label}</Link>)}
    </nav>
    {tab && (details.loading ? <Loading/> : details.error ? <Feedback error>{details.error}</Feedback> : <>
      <Table columns={userSections[tab].columns} rows={details.value?.rows || []} visual={tab === 'wishlist'}/>
      {details.value?.next && <button className="secondary" onClick={() => setQuery({tab,after:details.value.next})}>Trang tiếp</button>}
    </>)}
  </>;
}

function TripSectionEditor({ tab, row, mode, onSave, onCancel }) {
  const [role, setRole] = useState(row.role || '');
  const adding = mode === 'create';
  const removing = mode === 'remove';
  return <FormAction onCancel={onCancel} onSubmit={values => onSave(Object.fromEntries(values))}>
    <h2>{adding ? 'Thêm hoạt động' : removing
      ? ({ itinerary:'Gỡ hoạt động', members:'Gỡ thành viên', stays:'Bỏ phương án lưu trú' }[tab])
      : ({ itinerary:'Sửa hoạt động', members:'Đổi vai trò thành viên', stays:'Sửa ghi chú lưu trú' }[tab])}</h2>
    {removing && <>
      <p><strong>{row.name}</strong> · {row.id}</p>
      {tab === 'members' && <p>Thành viên sẽ mất quyền truy cập chuyến. Nếu lời mời của chuyến còn hiệu lực, họ vẫn có thể tham gia lại.</p>}
      <label>Nhập mã bản ghi để xác nhận<input name="confirm" required maxLength={220} autoComplete="off"/></label>
    </>}
    {tab === 'itinerary' && !removing && <>
      <label>Tên hoạt động<input name="title" defaultValue={row.name} required maxLength={160}/></label>
      <label>Giờ bắt đầu<input name="time" type="time" defaultValue={row.time} readOnly={row.timeFixed && !!row.time} required/></label>
      {adding && <>
        <label>Địa điểm<input name="location" maxLength={240}/></label>
        <label>Loại giờ<select name="timeFixed" defaultValue="true"><option value="true">Giờ cố định</option><option value="false">Giờ linh hoạt</option></select></label>
      </>}
      <PositionEditor record={row}/>
      <label>URL ảnh hoạt động<input name="imageUrl" defaultValue={row.image || ''}/></label>
      <label>Ghi chú<textarea name="note" defaultValue={row.note} rows={3} maxLength={1200}/></label>
    </>}
    {tab === 'members' && !removing && <>
      <p>{row.name} · {row.id}</p>
      <label>Vai trò mới<select name="role" value={role} onChange={event => setRole(event.target.value)}>
        <option value="VIEWER">Người xem</option><option value="EDITOR">Người chỉnh sửa</option><option value="OWNER">Chuyển quyền chủ chuyến</option>
      </select></label>
      {role === 'OWNER' && <>
        <p>Chủ chuyến hiện tại trở thành người chỉnh sửa. Thành viên nhận quyền sẽ thấy thông báo trong ứng dụng.</p>
        <label>Nhập mã thành viên nhận quyền<input autoComplete="off" name="confirm" required maxLength={220}/></label>
      </>}
    </>}
    {tab === 'stays' && !removing && <label>Ghi chú shortlist<textarea name="notes" defaultValue={row.notes} rows={3} maxLength={1200}/></label>}
    <label>Lý do<input name="reason" required maxLength={240}/></label>
  </FormAction>;
}

function TripDetail({ available }) {
  const { id } = useParams();
  const [selected, setSelected] = useSearchParams();
  const [revision, setRevision] = useState(0);
  const [edit, setEdit] = useState(false);
  const [sectionEdit, setSectionEdit] = useState(null);
  const [dayIndex,setDayIndex] = useState(0);
  const tab = selected.get('tab') || 'overview';
  const clean = encodeURIComponent(id);
  const data = useResource('trips/' + clean, revision);
  const internal = ['members','stays','logs'].includes(tab);
  const section = useResource(internal ? 'trips/' + clean + '/' + tab + '?' + selected : null, revision);
  const external = ['finance','media'].includes(tab) && available(tab);
  if (data.loading) return <Loading/>;
  if (data.error) return <Feedback error>{data.error}</Feedback>;
  const trip = data.value;
  const editableTrip = available('writeTrips') && trip.status !== 'deleting';
  async function saveSection(values) {
    const { row, tab: editTab, dayIndex, mode } = sectionEdit;
    if (mode === 'create') values.timeFixed = values.timeFixed === 'true';
    await adminApi('trips/' + clean + '/' + editTab, { method:'PATCH', data:{
      ...values, action:mode || 'update', id:row.id, dayIndex, tripRevision:trip.revision,
      revision: editTab === 'itinerary' ? trip.revision : row.revision
    } });
    setSectionEdit(null);
    setRevision(value => value + 1);
  }
  const tabs = [['overview','Tổng quan'],['itinerary','Lịch trình'],['map','Bản đồ'],['members','Thành viên'],['stays','Lưu trú'],
    ...[['finance','Chi tiêu'],['media','Ảnh']].filter(([key]) => available(key)),['logs','Nhật ký']];
  return <><Back to="/trips"/><PageTitle title={trip.name} description={[trip.destination, showDate(trip.startDate) + ' – ' + showDate(trip.endDate)].filter(Boolean).join(' · ')}>
    <div className="actions"><Badge value={trip.status}/>{editableTrip &&
      <button className="secondary" onClick={() => setEdit(!edit)}>Sửa thông tin</button>}</div>
  </PageTitle>
    {edit && <FormAction onCancel={() => setEdit(false)} onSubmit={async values => {
      await adminApi('trips/' + clean, { method:'PATCH', data:{ ...Object.fromEntries(values), version:trip.version } });
      setEdit(false); setRevision(revision + 1);
    }}>
      <label>Tên chuyến<input name="name" defaultValue={trip.name} required maxLength={160}/></label>
      <label>Mô tả<textarea name="description" defaultValue={trip.description} rows={3} maxLength={2500}/></label>
      <label>Lý do<input name="reason" required maxLength={240}/></label>
    </FormAction>}
    <nav className="tabs" aria-label="Nội dung chuyến">{tabs.map(([key,label]) => <Link key={key}
      className={tab === key ? 'selected' : ''} aria-current={tab === key ? 'page' : undefined}
      onClick={() => setSectionEdit(null)}
      to={'?tab=' + key + (['finance','media'].includes(key) ? '&tripId=' + clean : '')}>{label}</Link>)}</nav>
    {sectionEdit?.tab === tab && <TripSectionEditor key={[tab, sectionEdit.row.id, sectionEdit.dayIndex, sectionEdit.mode].join(':')}
      tab={tab} row={sectionEdit.row} mode={sectionEdit.mode} onSave={saveSection} onCancel={() => setSectionEdit(null)}/>}
    {tab === 'overview' && <div className="panel detail-sheet"><MediaImage src={trip.image} label={trip.name} className="detail-cover" eager/>
      <h2>Tổng quan chuyến</h2><p>Mã chuyến · {trip.id}</p>
      {trip.description && <p>{trip.description}</p>}
      {trip.destinationId && available('places') && <Link to={'/places/' + encodeURIComponent(trip.destinationId)}>Mở điểm đến</Link>}
      <p>Ngân sách · {trip.budgetAmount == null ? '—' : fmt.format(trip.budgetAmount) + ' ' + trip.currency}</p>
      <p>Số ngày có trong lịch trình · {trip.days.length}</p></div>}
    {tab === 'map' && <TripMap clean={clean} days={trip.days} selected={dayIndex} onDay={setDayIndex} revision={revision}/>}
    {tab === 'itinerary' && (trip.days.length ? <div className="day-stack">{trip.days.map((day,i) => <section className="panel detail-sheet" key={i}>
      <div className="actions"><h2>Ngày {day.day} · {showDate(day.date)}</h2>
        {editableTrip && <button className="secondary inline-edit" onClick={() => setSectionEdit({ tab, row:{}, dayIndex:i, mode:'create' })}>
          <Plus size={15}/> Thêm hoạt động
        </button>}
      </div>
      {day.activities.length ? <ol className="timeline">{day.activities.map((activity,j) => <li key={activity.id || j}>
        <time>{activity.time || '—'}</time><div>{activity.image && <MediaImage src={activity.image} label={activity.name} className="activity-image"/>}<strong>{activity.name}</strong>
          {activity.timeFixed && <span className="badge warning">Giờ cố định</span>}
          <p>{activity.location || 'Chưa có địa điểm'}</p>{activity.note && <p>{activity.note}</p>}
          {editableTrip && activity.id && <div className="actions">
            <button className="secondary inline-edit" onClick={() => setSectionEdit({ tab, row:activity, dayIndex:i })}>Sửa hoạt động</button>
            <button className="secondary inline-edit" onClick={() => setSectionEdit({ tab, row:activity, dayIndex:i, mode:'remove' })}>Gỡ hoạt động</button>
          </div>}</div>
      </li>)}</ol> : <p>Ngày này chưa có hoạt động.</p>}</section>)}</div> : <Feedback>Chưa có lịch trình.</Feedback>)}
    {internal && (section.loading ? <Loading/> : section.error ? <Feedback error>{section.error}</Feedback> :
      <>{tab === 'stays' && section.value?.rows.length > 0 && <OperationsMap rows={section.value.rows} label="Vị trí chỗ ở đã lưu"/>}
      <Table columns={options[tab].columns} rows={section.value?.rows || []} visual={['members','stays'].includes(tab)}
        action={editableTrip && ['members','stays'].includes(tab) ? row => (
          (tab === 'members' ? row.status === 'JOINED' && ['VIEWER','EDITOR'].includes(row.role) : row.status === 'shortlist') &&
          <div className="actions">
            <button className="secondary inline-edit" onClick={() => setSectionEdit({ tab, row })}>
              {tab === 'members' ? 'Đổi vai trò' : 'Sửa ghi chú'}
            </button>
            <button className="secondary inline-edit" onClick={() => setSectionEdit({ tab, row, mode:'remove' })}>
              {tab === 'members' ? 'Gỡ thành viên' : 'Bỏ phương án'}
            </button>
          </div>
        ) : undefined}/>
      {section.value?.next && <button className="secondary" onClick={() => setSelected({ tab, after: section.value.next })}>Trang tiếp</button>}</>)}
    {external && <CollectionPage key={tab} resource={tab} fixedTrip={id} embedded editable={tab === 'finance' && available('writeFinance')}
      onCover={tab === 'media' && editableTrip ? async (photoId,reason) => {
        await adminApi('trips/' + clean + '/cover',{ method:'PATCH',data:{ id:photoId,reason,revision:trip.revision } });
        setRevision(value => value+1);
      } : undefined}/>}
  </>;
}

function TripMap({clean,days,selected,onDay,revision}) {
  const [requested,setRequested] = useState(null);
  const day = days[selected];
  const data = useResource(requested === selected && day ? 'trips/' + clean + '/route?day=' + selected : null,revision);
  if (!day) return <Feedback>Chưa có ngày để hiển thị bản đồ.</Feedback>;
  const rows = day.activities.map((item,index) => ({...item,id:item.id || 'activity-' + index}));
  const lines = data.value?.ready ? data.value.legs.flatMap(leg => leg.points?.length > 1 ? [leg.points] : []) : null;
  return <div className="day-stack">
    <div className="toolbar map-toolbar"><label>Ngày lịch trình<select value={selected} onChange={event => {
      setRequested(null); onDay(Number(event.target.value));
    }}>{days.map((item,index) => <option key={index} value={index}>Ngày {item.day} · {showDate(item.date)}</option>)}</select></label>
      <button className="secondary" type="button" disabled={data.loading} onClick={() => setRequested(selected)}>Tính tuyến ô tô</button></div>
    <OperationsMap rows={rows} label="Bản đồ lịch trình theo ngày" routeLines={lines}/>
    {lines === null && <small>Nét đứt nối các hoạt động liên tiếp có vị trí để minh họa thứ tự.</small>}
    {data.loading && <Loading/>}
    {(data.error || data.value?.reason) && <Feedback error={Boolean(data.error)}>{data.error || data.value.reason}</Feedback>}
    {data.value?.legs.length > 0 && <ul className="route-legs">{data.value.legs.map(leg => <li key={leg.index}>
      Chặng {leg.index+1} → {leg.index+2}: {leg.error || (leg.meters != null && leg.seconds != null ?
        fmt.format(leg.meters / 1000) + ' km · ' + fmt.format(Math.round(leg.seconds/60)) + ' phút' : 'Có hình tuyến')}
    </li>)}</ul>}
  </div>;
}

function Operations() {
  const data = useResource('operations');
  return <><PageTitle title="Trạng thái dịch vụ" description="Tín hiệu vận hành mà máy chủ quan sát được."/>
    {data.loading ? <Loading/> : data.error ? <Feedback error>{data.error}</Feedback> : <div className="panel detail-sheet">
      <h2>Firestore</h2><p>Đã đọc bản ghi cấu hình tại {new Date(data.value.observedAt).toLocaleString('vi-VN')}.</p>
      <h2>Định tuyến Goong</h2><p>{data.value.goongConfigured ? 'Có cấu hình. Kiểm tra từng chặng từ bản đồ lịch trình.' : 'Chưa cấu hình dịch vụ.'}</p>
      <h2>Kho ảnh Supabase riêng</h2><p>{data.value.privateMediaConfigured ? 'Có cấu hình cấp URL có thời hạn.' : 'Chưa cấu hình cấp URL có thời hạn.'}</p>
      <p className="muted">Hàng chờ trên thiết bị chưa gửi tín hiệu đến Web Admin.</p>
    </div>}</>;
}
function SettingsPage({ editable }) {
  const data = useResource('settings');
  return <><PageTitle title="Cài đặt" description="Cấu hình riêng cho Web Admin."/>{data.loading ? <Loading/> : data.error ? <Feedback error>{data.error}</Feedback> :
    editable ? <FormAction onSubmit={values => adminApi('settings', { method:'PATCH', data:Object.fromEntries(values) })}>
      <label>Tên khu vực quản trị<input name="heading" required maxLength={80} defaultValue={data.value.heading}/></label>
      <label>Email hỗ trợ<input name="supportEmail" type="email" defaultValue={data.value.supportEmail}/></label>
    </FormAction> : <div className="panel detail-sheet">{data.value.heading}</div>}</>;
}

export default function AdminApp() {
  const [state,setState] = useState({ loading:true });
  useEffect(() => observeAdminSession(setState), []);
  return <BrowserRouter>{state.loading ? <main className="content"><Loading/></main> :
    state.actor ? <Shell actor={state.actor}/> : <SignIn denied={state.denied}/>}</BrowserRouter>;
}
