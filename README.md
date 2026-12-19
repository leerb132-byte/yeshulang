# 예슐랭 가이드

둘이서 쓰는 맛집 기록 웹앱. 카카오맵(지도·가게 검색) + Supabase(기록·사진·로그인).

- 주소: https://leerb132-byte.github.io/yeshulang/
- 설정값: `config.js` (Supabase URL·anon 키, 카카오 JavaScript 키 — 모두 공개용 키)
- 기록은 Supabase `items` 표, 사진은 `photos` 보관함. 로그인한 사람만 읽고 쓸 수 있음.

## 파일
- `index.html` — 화면 전체 (목록·지도·기록 시트)
- `shim.js` — 화면의 `api/...` 요청을 Supabase·카카오로 처리
- `config.js` — 키 3개
- `manifest.webmanifest`, `icon*` — 홈 화면에 추가할 때 아이콘
