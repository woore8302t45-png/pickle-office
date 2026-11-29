#!/bin/sh
# 저장소가 만들어진 뒤 이 스크립트 한 번이면 배포 완료.
#   sh deploy.sh
set -e
cd "$(dirname "$0")"

REPO="woore8302t45-png/pickle-office"

echo "1) 원격 연결"
git remote remove origin 2>/dev/null || true
git remote add origin "https://github.com/${REPO}.git"

echo "2) 푸시"
git push -u origin main

echo "3) GitHub Pages 활성화 (main / root)"
gh api -X POST "repos/${REPO}/pages" \
  -f "source[branch]=main" -f "source[path]=/" \
  || gh api -X PUT "repos/${REPO}/pages" -f "source[branch]=main" -f "source[path]=/" \
  || echo "!! Pages API 거부 — 저장소 Settings → Pages 에서 Branch: main / root 선택 필요"

echo "4) 배포 상태 확인"
sleep 20
gh api "repos/${REPO}/pages" --jq '"status=" + (.status // "?") + " url=" + (.html_url // "?")' || true
curl -s -o /dev/null -w "site HTTP %{http_code}\n" "https://woore8302t45-png.github.io/pickle-office/" || true
