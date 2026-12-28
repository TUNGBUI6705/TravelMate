import { Link, useSearchParams } from 'react-router';
import { ArrowUpRight, CalendarDays, Download, Image, Luggage, MapPin, Users, Wallet } from 'lucide-react';
import { ReportQueryBuilder } from './reportQuery';
import { useResource } from './useAdminResource';

const formatter = new Intl.NumberFormat('vi-VN',{maximumFractionDigits:2});
const format = value => formatter.format(value);
const dateText = new Intl.DateTimeFormat('vi-VN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Ho_Chi_Minh'});
const date = (value = Date.now()) => new Date(value + 7 * 3600000).toISOString().slice(0,10);
const relevant = ['trips-time','trips-state','places-images','places-region','finance','review-scores'];
const tripStatuses = { upcoming:'Sắp khởi hành',ongoing:'Đang diễn ra',completed:'Đã kết thúc',cancelled:'Đã hủy',deleting:'Đang dọn' };
const tones = { teal:'#0f766e',blue:'#2563eb',green:'#15803d',violet:'#7c3aed',amber:'#b45309',red:'#b91c1c',gray:'#64748b' };

function linkTo(filter, available) {
  if (!filter || !available(filter.resource)) return null;
  const { resource,...values } = filter;
  return '/' + resource + '?' + new URLSearchParams(Object.entries(values).filter(([,value]) => value));
}

export function csvCell(value) {
  const input = String(value ?? '');
  const safe = typeof value !== 'number' && /^\s*[=+\-@\t\r\n]/.test(input) ? "'" + input : input;
  return '"' + safe.replaceAll('"','""') + '"';
}

function exportReport(report) {
  const lines = [
    ['Phạm vi',report.filter.from,report.filter.to,report.timeZone],
    ['Tỉnh/thành',report.filter.province || 'Tất cả','Trạng thái chuyến',report.filter.status || 'Tất cả'],
    ['Nguồn','Firestore và Firebase Auth','Trích xuất',new Date(report.updatedAt).toISOString()],
    ['Hồ sơ thiếu ngày tạo',report.omitted.usersMissingCreatedAt,'Chuyến thiếu ngày tạo',report.omitted.tripsMissingCreatedAt],
    ['Biểu đồ','Nhóm','Mốc','Giá trị','Đơn vị'],
    ...report.series.flatMap(series => series.points.map(row => [series.title,row.label,row.key,row.value,series.unit]))
  ];
  const blob = new Blob(['\ufeff' + lines.map(row => row.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'travelmate-' + report.filter.from + '-' + report.filter.to + '.csv';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
}

function LinePlot({ points, unit }) {
  const width = 600, height = 220, left = 82, top = 18, bottom = 182, right = 576;
  const max = Math.max(1,...points.map(point => point.value));
  const x = i => points.length === 1 ? (left+right)/2 : left + i*(right-left)/(points.length-1);
  const y = value => bottom - Math.max(0,value)*(bottom-top)/max;
  const positions = points.map((point,i) => [x(i),y(point.value)]);
  const stepCount = Number.isInteger(max) && max < 5 ? max : 4;
  const ticks = Array.from({length:stepCount+1},(_,index) => index*max/stepCount);
  return <svg viewBox={`0 0 ${width} ${height}`} className="line-plot" role="img" aria-label={'Biểu đồ theo thời gian, đơn vị ' + unit}>
    {ticks.map(tick => <g key={tick}><line x1={left} x2={right} y1={y(tick)} y2={y(tick)} className="chart-guide"/>
      <text x={left-8} y={y(tick)+4} textAnchor="end">{format(tick)}</text></g>)}
    {positions.length > 1 && <polygon fill="#d9f2eb" points={`${positions[0][0]},${bottom} ${positions.join(' ')} ${positions.at(-1)[0]},${bottom}`}/>}
    <polyline points={positions.join(' ')} fill="none" stroke={tones.teal} strokeWidth="3"/>
    {positions.map(([cx,cy],i) => <circle key={points[i].key} cx={cx} cy={cy} r="4" fill={tones.teal}>
      <title>{points[i].key + ': ' + format(points[i].value) + ' ' + unit}</title>
    </circle>)}
    {points.filter((_,i) => i === 0 || i === points.length-1 || i === Math.floor((points.length-1)/2)).map(point => {
      const index = points.indexOf(point);
      return <text key={point.key} x={x(index)} y={height-11} textAnchor="middle">{point.label}</text>;
    })}
  </svg>;
}

function BarPlot({ points, available }) {
  const max = Math.max(1,...points.map(point => point.value));
  return <ul className="chart-bars">{points.slice(0,8).map(point => {
    const href = linkTo(point.filter,available);
    const name = <>{point.label}{href && <ArrowUpRight size={13}/>}</>;
    return <li key={point.key}><span>{href ? <Link to={href}>{name}</Link> : name}</span>
      <span className="chart-track" aria-hidden="true"><i style={{width:100 * (point.value/max) + '%',background:tones[point.tone]}}/></span>
      <strong>{format(point.value)}</strong></li>;
  })}</ul>;
}

function Chart({ series, available }) {
  const points = series.points;
  const Plot = series.kind === 'line' ? LinePlot : BarPlot;
  return <section className="panel chart-card" aria-label={series.title}>
    <div className="chart-heading"><h2>{series.title}</h2><small>{series.unit}</small></div>
    {!points.length ? <p className="muted">Chưa có bản ghi trong kỳ.</p> :
      <Plot points={points} unit={series.unit} available={available}/>}
    {points.length > 0 && <details><summary>Xem bảng dữ liệu ({points.length})</summary>
      <table><thead><tr><th scope="col">Nhóm</th><th scope="col">Giá trị</th></tr></thead><tbody>
        {points.map(point => <tr key={point.key}><td>{point.label}</td><td>{format(point.value)}</td></tr>)}
      </tbody></table>
    </details>}
  </section>;
}

export function Analytics({ available, overview = false }) {
  const [query,setQuery] = useSearchParams();
  const current = useResource(available('reports') ? 'reports?' + query : null);
  const report = current.value;
  function setPeriod(days) {
    const to = date();
    const from = date(Date.now()-(days-1)*86400000);
    setQuery(new ReportQueryBuilder(query).withPeriod(from, to).build());
  }
  const metrics = [
    ['trips','Chuyến tạo trong kỳ',Luggage,'teal'],['places','Điểm đến hiện có',MapPin,'blue'],
    ['users','Hồ sơ tạo trong kỳ',Users,'violet'],['amount','Chi tiêu chuyến',Wallet,'green'],['photos','Ảnh tạo trong kỳ',Image,'amber']
  ];
  return <>
    <header className="page-title"><div><h1>{overview ? 'Vận hành TravelMate' : 'Báo cáo nghiệp vụ'}</h1>
      <p>{overview ? 'Tổng quan dữ liệu TravelMate Android trên máy chủ.' : 'Bộ lọc, biểu đồ và số liệu chi tiết theo kỳ.'}</p></div>
      {overview && available('reports') && <Link className="secondary" to={'/reports?' + query}>Mở báo cáo <ArrowUpRight size={16}/></Link>}
      {!overview && report && <button className="secondary" onClick={() => exportReport(report)}><Download size={16}/> Tải CSV</button>}
    </header>
    {!available('reports') ? <div className="panel detail-sheet">Chọn mục nghiệp vụ từ thanh điều hướng để xử lý các bản ghi được cấp.</div> : <>
      <form className="panel report-filters" key={query.toString()} onSubmit={event => {
        event.preventDefault();
        const { from, to, ...filters } = Object.fromEntries(new FormData(event.currentTarget));
        setQuery(new ReportQueryBuilder().withPeriod(from, to).withFilters(filters).build());
      }}>
        <div className="actions report-period"><CalendarDays size={18}/>{[7,30,90].map(days =>
          <button className="secondary" key={days} type="button" onClick={() => setPeriod(days)}>{days} ngày</button>)}</div>
        <label>Từ ngày<input type="date" name="from" defaultValue={query.get('from') || date(Date.now()-29*86400000)} required/></label>
        <label>Đến ngày<input type="date" name="to" defaultValue={query.get('to') || date()} required/></label>
        <label>Tỉnh / Thành phố<select name="province" defaultValue={query.get('province') || ''}>
          <option value="">Tất cả</option>{[...new Set([query.get('province'),...(report?.provinces || [])].filter(Boolean))].map(key => <option key={key}>{key}</option>)}
        </select></label>
        <label>Trạng thái chuyến<select name="status" defaultValue={query.get('status') || ''}>
          <option value="">Tất cả</option>{Object.entries(tripStatuses).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label>Nguyên tệ<select name="currency" defaultValue={query.get('currency') || ''}>
          <option value="">Tự chọn theo dữ liệu</option>{[...new Set([query.get('currency'),...(report?.currencies || [])].filter(Boolean))].map(key => <option key={key}>{key}</option>)}
        </select></label>
        <button className="primary" type="submit">Áp dụng</button>
      </form>
      {current.loading ? <div className="panel feedback" role="status">Đang tổng hợp Firestore…</div> :
        current.error ? <div className="panel feedback error" role="alert">{current.error}</div> : report && <>
          <div className="kpis analytics-kpis">{metrics.map(([key,label,Icon,tone]) =>
            <div className="panel stat" key={key}><span className="metric-icon" style={{color:tones[tone]}}><Icon size={19}/></span>
              <p>{label}</p><strong>{key === 'amount' && !report.filter.currency ? '—' : format(report.totals[key])}</strong>
              {key === 'amount' && <small>{report.filter.currency || 'Chưa có nguyên tệ'}</small>}
            </div>)}</div>
          <div className="chart-grid">{report.series.filter(series => !overview || relevant.includes(series.key))
            .map(series => <Chart key={series.key} series={series} available={available}/>)}</div>
          <footer className="report-source">
            Firestore và Firebase Auth · {dateText.format(report.updatedAt)} · GMT+7. Kỳ áp dụng theo ngày ghi nhận từng nghiệp vụ.
            Bộ lọc trạng thái áp dụng cho nhóm chuyến và dữ liệu thuộc chuyến. Hồ sơ và hộp thư là tổng hợp toàn hệ thống.
            {report.omitted.tripsMissingCreatedAt + report.omitted.usersMissingCreatedAt > 0 &&
              <span> Thiếu ngày tạo: {format(report.omitted.usersMissingCreatedAt)} hồ sơ, {format(report.omitted.tripsMissingCreatedAt)} chuyến.</span>}
          </footer>
        </>}
    </>}
  </>;
}
