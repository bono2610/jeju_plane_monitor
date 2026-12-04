// 제주공항 운항정보 중계기 — 한국공항공사 API를 키를 숨긴 채 대신 호출하고, 화면에 맞게 정리해서 돌려줍니다.
// 데이터: 한국공항공사_실시간 항공기 운항정보 조회_GW (공공데이터포털 15158625)
//
// [준비] Vercel → Settings → Environment Variables
//   AIRPORT_API_KEY : 공공데이터포털 "Decoding" 인증키
//
// [사용] /api/flights?io=O&line=D&date=20261210
//   io   : O(출발) / I(도착)
//   line : D(국내선) / I(국제선) / all(둘 다)
//   date : yyyyMMdd (오늘 기준 3일 전 ~ 6일 후, 없으면 오늘)
// 이 세 가지 말고 다른 값은 받지 않습니다. (내 키로 아무 요청이나 대신 보내지 않도록)

const BASE_URL = 'https://apis.data.go.kr/B551178/flight-status';
const AIRPORT = 'CJU';
const PAGE_SIZE = 100;   // 이 API는 100건 초과 요청 시 오류/빈 결과
const MAX_PAGES = 15;    // 안전장치 (최대 1,500행)

const AIRPORT_NAMES = {
  GMP: '김포', PUS: '김해', CJU: '제주', TAE: '대구', KWJ: '광주', CJJ: '청주',
  MWX: '무안', USN: '울산', RSU: '여수', KUV: '군산', WJU: '원주', YNY: '양양',
  HIN: '사천', KPO: '포항경주', ICN: '인천',
  NRT: '도쿄/나리타', HND: '도쿄/하네다', KIX: '오사카/간사이', FUK: '후쿠오카',
  PVG: '상하이/푸동', PEK: '베이징', PKX: '베이징/다싱', TPE: '타이베이',
  HKG: '홍콩', MFM: '마카오', BKK: '방콕', SIN: '싱가포르', KUL: '쿠알라룸푸르',
  HGH: '항저우', NKG: '난징', CAN: '광저우', SZX: '선전', XIY: '시안',
  TSN: '톈진', SHE: '선양', DLC: '다롄', CGQ: '창춘', HRB: '하얼빈', TAO: '칭다오'
};

const AIRLINE_NAMES = {
  KE: '대한항공', OZ: '아시아나항공', '7C': '제주항공', LJ: '진에어', TW: '티웨이항공',
  BX: '에어부산', ZE: '이스타항공', RS: '에어서울', YP: '에어프레미아', RF: '에어로케이',
  '4H': '하이에어', CA: '중국국제항공', MU: '중국동방항공', CZ: '중국남방항공',
  HO: '길상항공', CI: '중화항공', BR: '에바항공', CX: '캐세이퍼시픽', JL: '일본항공',
  NH: '전일본공수', VJ: '비엣젯항공', SQ: '싱가포르항공', AK: '에어아시아'
};

/* ───────────── 진입점 ───────────── */

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const key = process.env.AIRPORT_API_KEY;
  if (!key) return res.status(500).json({ error: 'Vercel 환경변수 AIRPORT_API_KEY(공공데이터포털 Decoding 키)를 먼저 넣고 다시 배포해 주세요' });

  const q = req.query || {};
  const io = q.io === 'I' ? 'I' : 'O';
  const line = q.line === 'I' ? 'I' : q.line === 'all' ? 'all' : 'D';
  const today = kstDate(0);
  const date = validDate(q.date) || today;
  const isToday = date === today;

  try {
    const lines = line === 'all' ? ['D', 'I'] : [line];
    const parts = await Promise.all(lines.map(l => fetchAll(key, io, l, date)));
    const flights = clean(parts.flat(), io);

    const summary = { total: flights.length, normal: 0, delay: 0, cancel: 0 };
    flights.forEach(f => { summary[f.status]++; });

    // 같은 조회는 잠깐 동안 결과를 나눠 씀 → 여러 명이 눌러도 API 호출 횟수 절약
    res.setHeader('Cache-Control', `s-maxage=${isToday ? 60 : 600}, stale-while-revalidate=60`);
    return res.status(200).json({
      airport: AIRPORT, airportName: '제주',
      io, line, date, isToday,
      updatedAt: kstStamp(),
      summary, flights
    });
  } catch (e) {
    return res.status(502).json({ error: String(e.message || e).replaceAll(key, '***') });
  }
}

/* ───────────── 데이터 수집 ───────────── */

async function fetchAll(key, io, line, date) {
  let items = [], page = 1, total = Infinity;
  while (items.length < total && page <= MAX_PAGES) {
    const r = await fetchPage(key, io, line, date, page);
    total = r.total;
    items = items.concat(r.items);
    if (!r.items.length) break;
    page++;
  }
  return items;
}

async function fetchPage(key, io, line, date, pageNo) {
  const params = { serviceKey: key, type: 'json', airport_code: AIRPORT, searchday: date, line, pageNo, numOfRows: PAGE_SIZE };
  const qs = Object.entries(params).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
  const r = await fetch(`${BASE_URL}/${io === 'O' ? 'depart' : 'arrival'}?${qs}`, { signal: AbortSignal.timeout(8000) });
  const text = await r.text();

  // 키 오류 등은 XML로 오는 경우가 있어 먼저 확인
  const authMsg = /<returnAuthMsg>([^<]*)<\/returnAuthMsg>/.exec(text);
  if (authMsg) throw new Error('API 인증 오류: ' + authMsg[1] + ' (키 발급 직후라면 1~2시간 뒤 다시 시도)');
  if (!r.ok) throw new Error('HTTP ' + r.status + ' - ' + text.slice(0, 200));

  let raw;
  try { raw = JSON.parse(text); } catch { throw new Error('JSON이 아닌 응답: ' + text.slice(0, 200)); }

  // 이 API는 오류도 HTTP 200으로 보내는 경우가 있어 본문으로 판별
  if (raw.OpenAPI_ServiceResponse) {
    const h = raw.OpenAPI_ServiceResponse.cmmMsgHeader || {};
    throw new Error('API 오류 ' + (h.returnReasonCode || '') + ': ' + (h.returnAuthMsg || h.errMsg || ''));
  }
  const header = (raw.response && raw.response.header) || raw.header || {};
  const code = String(header.resultCode || '00');
  if (code !== '00' && code !== '0') throw new Error('API 응답 오류 ' + code + ': ' + (header.resultMsg || ''));

  const body = (raw.response && raw.response.body) || raw.body || {};
  let items = body.items ? (body.items.item || body.items) : [];
  if (!items || items === '') items = [];
  if (!Array.isArray(items)) items = [items];
  return { items, total: Number(body.totalCount || 0) };
}

/* ───────────── 정리 ───────────── */

function clean(items, io) {
  // 1) 코드쉐어 중복 제거: 주편명이거나 코드쉐어 정보가 없는 행만
  // 2) 같은 운항 고유값(fid)이 두 번 오는 경우 제거
  const seen = new Set(), out = [];
  for (const it of items) {
    const f = normalize(it, io);
    if (f.master && f.master !== f.flight) continue;
    const k = f.fid || (f.flight + f.schedDt);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(f);
  }
  return out.sort((a, b) => a.schedDt.localeCompare(b.schedDt));
}

/** 응답 필드를 화면용으로 통일 (필드명이 조금 달라도 동작하도록 후보를 여러 개 둠) */
function normalize(it, io) {
  const pick = (...names) => {
    for (const n of names) {
      const v = it[n];
      if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim();
    }
    return '';
  };

  const flight = pick('flightid', 'flightId', 'airFln', 'flight_id');
  const schedDt = digits(pick('scheduledatetime', 'scheduleDateTime', 'std'));
  const estDt = digits(pick('estimateddatetime', 'estimatedDateTime', 'etd'));
  const remark = pick('rmkKor', 'remark', 'rmk');

  const cityCode = io === 'O'
    ? pick('arrvAirportCode', 'arrAirportCode', 'arrivalAirportCode', 'city')
    : pick('depAirportCode', 'departureAirportCode', 'city');
  const cityName = io === 'O'
    ? pick('arrvAirport', 'arrAirport', 'arrivedKor', 'arr_airport')
    : pick('depAirport', 'boardingKor', 'dep_airport');

  const airline = pick('airline', 'airlineKor', 'airlineKorean', 'airlineNm', 'airlineName')
    || AIRLINE_NAMES[flight.slice(0, 2)] || '';

  let status = 'normal';
  if (/결항|취소|CNL|CANCEL/i.test(remark)) status = 'cancel';
  else if (/지연|DLY|DELAY/i.test(remark)) status = 'delay';
  else if (schedDt.length >= 12 && estDt.length >= 12 && diffMin(schedDt, estDt) >= 30) status = 'delay';

  return {
    fid: pick('fid', 'f_id'),
    flight,
    master: pick('masterflightid', 'masterFlightId', 'masterflightId'),
    airline,
    city: cityName || AIRPORT_NAMES[cityCode] || cityCode,
    cityCode,
    schedDt, estDt,
    std: hhmm(schedDt),
    etd: hhmm(estDt),
    gate: pick('gate', 'gatenumber', 'gateNumber'),
    remark,
    status
  };
}

/* ───────────── 유틸 (Vercel 서버는 UTC 기준이라 한국시간으로 맞춤) ───────────── */

function kstDate(offsetDays) {
  const d = new Date(Date.now() + 9 * 3600e3 + offsetDays * 86400e3);
  return d.toISOString().slice(0, 10).replace(/-/g, '');
}
function kstStamp() {
  return new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 19).replace('T', ' ');
}
/** D-3 ~ D+6 범위의 yyyyMMdd만 허용 */
function validDate(s) {
  s = String(s || '').replace(/\D/g, '');
  if (s.length !== 8) return '';
  for (let i = -3; i <= 6; i++) if (kstDate(i) === s) return s;
  return '';
}
const digits = v => String(v || '').replace(/\D/g, '');
function hhmm(d) {
  if (d.length >= 12) d = d.substr(8, 4);
  else if (d.length >= 4) d = d.slice(-4);
  else return '';
  return d.slice(0, 2) + ':' + d.slice(2);
}
const toUtc = d => Date.UTC(+d.substr(0, 4), +d.substr(4, 2) - 1, +d.substr(6, 2), +d.substr(8, 2), +d.substr(10, 2));
const diffMin = (a, b) => Math.round((toUtc(b) - toUtc(a)) / 60000);
