# Home Receipt — Gemini AI 영수증 OCR & Notion 가계부 웹앱

기존 `Receipt-OCR`(로컬 Python VLM + Next.js)의 기능을 **단일 Next.js 풀스택 웹앱 + Gemini API**로 재구성한 개인용 영수증 가계부 웹앱입니다.

## 주요 기능
- **사진 업로드 / 스마트폰 촬영 / 드래그&드롭 / 클립보드 붙여넣기(`Ctrl+V`)** 지원
- **Gemini 4 API 기반 일본 영수증 정밀 OCR** (`gemini-4-hydrogen` 기본, 설정에서 `gemini-4-neon` · `gemini-4-carbon` 변경 가능)
  - 내세(`内税`) / 외세(`外税`) 8%·10% 자동 판별 및 세금 포함 금액 자동 환산
  - 묶음 할인(`まとめ売り値引`) 중복 품목 제거 및 할인 내역 비고 자동 기록
  - 키워드 기반 카테고리 자동 분류 규칙 + 웹 UI에서 규칙 추가/삭제
- **품목별 실시간 편집 및 Notion 자동 연동**
  - **월별 데이터베이스 자동 생성 모드(`monthly_page`)**: 결제일 기준 `YYYY年MM月 家計簿` DB 자동 생성 및 스키마 동기화
  - **단일 데이터베이스 모드(`single_db`)**: 지정된 1개 DB에 기록
  - 컬럼 스키마: `カテゴリー | 決済日 | 品目名 | 金額 | 数量 | 決済手段 | 決済場所 | 備考`
- **처리 이력 관리** 및 **모바일 접속용 QR 코드** 제공

## 설정 방법

1. 루트 폴더의 `.env` 파일을 열고 `GEMINI_API_KEY`를 입력합니다 (`.env`는 `.gitignore`에 포함되어 Git에 올라가지 않습니다):

```env
# 개인용 접속 비밀번호 (설정 시 모든 화면과 API가 비밀번호로 보호됨)
APP_PASSWORD=본인만_아는_비밀번호

GEMINI_API_KEY=여기에_발급받은_Gemini_API_키_입력
GEMINI_MODEL=gemini-4-hydrogen

NOTION_TOKEN=ntn_...
NOTION_MODE=monthly_page
NOTION_PARENT_PAGE_ID=...
NOTION_DATABASE_ID=...
```

2. 의존성 설치 및 실행:

```bash
npm install
npm run dev
```

3. 브라우저에서 `http://localhost:3000` 접속 (같은 Wi-Fi의 스마트폰에서는 상단 **スマホで開く** QR 코드로 바로 접속 가능).
