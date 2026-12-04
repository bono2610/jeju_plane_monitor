// 제주 하늘 레이더 중계기 — adsb.lol 실시간 항공기 위치를 받아 화면에 넘겨줍니다.
// 주소 예: /api/planes?lat=33.45&lon=126.6&dist=100   (dist: 해리(NM), 최대 250)

const num = (v, def, min, max) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : def;
};

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();

  const lat = num(req.query.lat, 33.45, -90, 90);
  const lon = num(req.query.lon, 126.6, -180, 180);
  const dist = Math.round(num(req.query.dist, 100, 1, 250));

  try {
    const r = await fetch(`https://api.adsb.lol/v2/point/${lat}/${lon}/${dist}`, {
      headers: { 'User-Agent': 'jeju-sky-radar (Jeju Special Self-Governing Province AI training)' },
      signal: AbortSignal.timeout(8000)
    });
    if (!r.ok) throw new Error('adsb.lol HTTP ' + r.status);
    const j = await r.json();

    const planes = (j.ac || [])
      .filter(a => typeof a.lat === 'number' && typeof a.lon === 'number')
      .map(a => {
        const ground = a.alt_baro === 'ground';
        const altFt = ground ? 0 : (typeof a.alt_baro === 'number' ? a.alt_baro : a.alt_geom);
        const rate = typeof a.baro_rate === 'number' ? a.baro_rate : a.geom_rate;
        return {
          id: a.hex,
          cs: (a.flight || '').trim() || a.r || a.hex,
          reg: a.r || null,                                   // 등록부호 (예: HL8xxx)
          type: a.t || null,                                  // 기종 (예: B738)
          lat: a.lat, lon: a.lon,
          alt: typeof altFt === 'number' ? Math.round(altFt * 0.3048) : null,   // m
          ground,
          spd: typeof a.gs === 'number' ? Math.round(a.gs * 1.852) : null,     // km/h
          track: typeof a.track === 'number' ? a.track : null,                 // 도
          vr: typeof rate === 'number' ? Math.round(rate * 0.3048) : 0,        // m/분
          squawk: a.squawk || null,
          age: typeof a.seen_pos === 'number' ? a.seen_pos : 0                 // 위치 받은 지 몇 초
        };
      });

    // 여러 사람이 동시에 봐도 10초 동안은 같은 결과를 나눠 씀 (원본 서버 부담↓)
    res.setHeader('Cache-Control', 's-maxage=10, stale-while-revalidate=20');
    return res.status(200).json({ time: Math.round((j.now || Date.now()) / 1000), source: 'adsb.lol', count: planes.length, planes });
  } catch (e) {
    return res.status(502).json({ error: '항공기 데이터를 받아오지 못했어요', detail: String(e.message || e) });
  }
}
