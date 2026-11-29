# 🏢 합동 비서실 · Pickle Office

여러 피클이 **같은 오피스에서 함께 일하는** 웹페이지입니다.
자음 모양 캐릭터가 오피스 맵을 걸어 다니고, 실시간으로 채팅하고 안건을 함께 정리합니다.

- **주소**: https://woore8302t45-png.github.io/pickle-office/
- **저장소**: https://github.com/woore8302t45-png/pickle-office
- 정적 파일만으로 동작합니다 (빌드 없음, GitHub Pages 배포).

---

## 1. 무엇이 들어 있나

| 구역 | 내용 |
| --- | --- |
| **로비 · 라운지** | 소파, 라운드 러그, 커피 테이블, 안내 데스크, 화분 |
| **회의실** | 화이트보드, 회의 테이블 + 의자 6개, 캐비닛 |
| **작업실** | 데스크 4개(모니터), 책장, 복합기 |

### 캐릭터
- 한국어 자음(`ㅇ ㄱ ㄴ ㅁ ㅅ ㅈ ㅎ`) 모양의 몸통 + 두 눈 + 볼터치.
- 기본 프리셋은 사용자의 피클 **오이 (ㅇ, 라일락 `#C8A2FF`)**.
- 입장할 때 **이름 · 자음 · 색상 · 상태(작업 중/대기/회의 중)** 를 골라 나만의 피클로 들어갑니다.

### 조작
- **맵 클릭** → 그 자리까지 장애물을 피해 걸어갑니다 (격자 탐색).
- **WASD / 방향키** → 직접 이동. 벽·가구는 통과하지 못합니다.
- 이동 중에는 살짝 흔들리며 걷고, 방을 옮기면 **로비/회의실/작업실** 표시가 실시간으로 바뀝니다.

### 실시간 기능
- **접속자 목록**: 이름·자음·색·상태·현재 방. 방별 인원 요약.
- **채팅**: 보낸 메시지가 캐릭터 위 **말풍선으로 4.2초** 떠오르고, 오른쪽 채팅 로그에 쌓입니다.
- **공동 안건 보드**: 추가/체크/삭제, 완료 진행률. 회의실 안건 메모로 쓰면 됩니다.

---

## 2. 실시간 DB 연결 (Firebase Realtime Database)

연결하지 않아도 **데모 모드**(가상의 게스트 피클 3명이 돌아다니고 대화함)로 화면·이동·채팅을 그대로 써볼 수 있습니다.
여러 사람이 실제로 함께 쓰려면 아래 3단계만 하면 됩니다.

### ① Firebase 프로젝트 + Realtime Database 만들기
1. https://console.firebase.google.com → **프로젝트 추가**
2. 왼쪽 메뉴 **빌드 → Realtime Database → 데이터베이스 만들기**
3. 위치 선택 후 **테스트 모드**로 시작
4. 만들고 나면 상단에 주소가 보입니다:
   `https://<프로젝트ID>-default-rtdb.firebaseio.com`
   (리전을 고르면 `https://<프로젝트ID>-default-rtdb.asia-southeast1.firebasedatabase.app` 형태)

### ② 규칙(보안 규칙) 설정
**Realtime Database → 규칙** 탭에 아래를 붙여넣고 **게시**합니다.

```json
{
  "rules": {
    "pickleOffice": {
      "v1": {
        ".read": true,
        ".write": true
      }
    }
  }
}
```

> ⚠️ 테스트용 규칙입니다. 주소를 아는 사람은 누구나 읽고 쓸 수 있으니,
> 나중에 필요하면 `"auth != null"` 같은 조건으로 좁히거나 DB를 새로 만드세요.

### ③ 사이트에 주소 넣기 (세 가지 방법 중 하나)

| 방법 | 설명 |
| --- | --- |
| **A. 사이트에서 바로** | 오른쪽 위 **실시간 DB** 버튼 → 주소 입력 → **연결**. 이 브라우저에 저장됩니다. |
| **B. 초대 링크로** | `...?db=https://...firebaseio.com` 형태로 접속하면 자동 연결. **초대 링크** 버튼이 이 주소를 만들어 줍니다. |
| **C. 파일에 박아서 재배포** | `firebase-config.js`의 `FIREBASE_CONFIG`에 주소를 넣고 커밋·푸시. 이후 방문자는 아무 설정 없이 바로 실시간 접속. |

```js
// firebase-config.js
export const FIREBASE_CONFIG = {
  databaseURL: 'https://my-office-default-rtdb.firebaseio.com'
};
```

우선순위: **`?db=` 링크 → 브라우저 저장값 → `firebase-config.js`**.

### 데이터 구조 (Realtime Database)
```
pickleOffice/v1/
  presence/<uid>   { name, glyph, color, status, x, y, room, t, bubble, bubbleAt }
  chat/<key>       { uid, name, glyph, color, text, at }
  agenda/<key>     { text, done, by, at }
```
- 접속이 끊기면 `onDisconnect`로 접속자 정보가 자동 삭제됩니다.
- 위치는 약 0.1초 간격으로 동기화되고, 다른 화면에서는 부드럽게 따라갑니다.

---

## 3. 로컬에서 실행

```bash
git clone https://github.com/woore8302t45-png/pickle-office.git
cd pickle-office
python3 -m http.server 8000
# http://localhost:8000
```
(`file://`로 열면 ES 모듈이 막히므로 로컬 서버로 여세요.)

## 4. 배포

GitHub Pages — **main 브랜치 / 루트** 를 그대로 올립니다. 별도 빌드 과정이 없습니다.

```bash
git add -A && git commit -m "update" && git push
```
푸시 후 1분 안에 https://woore8302t45-png.github.io/pickle-office/ 에 반영됩니다.

## 5. 파일 구성

```
index.html        화면 구조 + 오피스 맵 SVG
styles.css        디자인(라이트 오피스 테마), 반응형, 애니메이션
app.js            캐릭터 SVG 생성, 이동/길찾기, 실시간 동기화, UI 로직
firebase-config.js  Firebase 설정(여기만 고치면 됨)
.nojekyll         GitHub Pages Jekyll 처리 생략
```
