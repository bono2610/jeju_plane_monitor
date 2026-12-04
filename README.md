# 제주 하늘 상황실 + 운항현황판

제주 상공 실시간 항공기 지도(하늘상황실)와 제주공항 운항현황판을 한 묶음으로 담은 저장소입니다.
제주특별자치도 AI혁신추진단

## 파일 구성

| 파일 | 역할 |
|---|---|
| `index.html` | **완성본(화면1+2)**: 하늘상황실 지도 + 실제 결항·지연 연결, 상단 탭으로 운항현황판 전환 |
| `board.html` | **화면1**: 운항현황판 (실습 결과물과 같은 모양, 날짜별 조회) |
| `api/flights.js` | 운항정보 중계기: 한국공항공사 API를 키를 숨긴 채 대신 호출하고 정리해서 넘겨줌 |
| `api/planes.js` | 항공기 위치 중계기: adsb.lol에서 실시간 위치를 받아 넘겨줌 |
| `vercel.json` | 중계기를 서울 서버(icn1)에서 실행하도록 설정 |
| `package.json` | Vercel 설정용 (수정하지 않아도 됨) |

## 올리는 방법 (10분)

1. **GitHub에 새 저장소 만들기** → 이름 예: `jeju-sky-radar`
2. **파일 올리기**: "uploading an existing file" → 이 폴더 안의 파일을 **`api` 폴더째로** 끌어다 놓기 → Commit changes
3. **Vercel에 연결하기**: vercel.com → GitHub로 로그인 → Add New… → Project → 저장소 Import
4. **키 넣기**: Import 화면의 Environment Variables(또는 배포 후 Settings → Environment Variables)에
   `AIRPORT_API_KEY` = 공공데이터포털 **Decoding** 인증키 → Deploy (배포 후에 넣었다면 Redeploy)
5. **확인하기**
   - `https://내-프로젝트.vercel.app/api/flights` → 운항 목록 JSON이 나오면 정상
   - `https://내-프로젝트.vercel.app/board.html` → 운항현황판
   - `https://내-프로젝트.vercel.app` → 하늘상황실 → '지금 조회'

## 알아둘 점

- **운항정보는 '조회'할 때만 불러옵니다.** 하늘상황실의 자동 갱신(15초 등)은 비행기 위치만 다시 받으므로 공공데이터 호출 한도를 거의 쓰지 않습니다. 같은 조회 결과는 1분(다른 날짜는 10분) 동안 나눠 씁니다.
- **시연용 샘플**: 날씨가 좋아 결항이 없는 날에는 상단 메뉴에서 '결항 대란 (시연용 샘플)'을 고르면 결항 경보·상황보고 문구를 보여줄 수 있습니다.
- 레이더 편명(JJA306)은 운항정보 편명(7C306)으로 바꿔 연결되고, 목록에 ✈로 표시됩니다.
- 키 발급 직후에는 "SERVICE_KEY_IS_NOT_REGISTERED" 오류가 날 수 있습니다. 1~2시간 뒤 다시 시도하세요.
- 항공기 데이터는 adsb.lol 공개 데이터(ODbL)이며, 조회 사이의 움직임은 속도·방향으로 계산한 추정 위치입니다.
- 기관망에서 vercel.app·adsb.lol 접속이 막힐 수 있으니 강의장 망에서 미리 확인하세요.
