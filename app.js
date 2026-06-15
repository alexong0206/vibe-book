/* ── 기술노트 바이브코딩 뷰어 앱 ── */

// ── 마크다운 파싱 설정 ──
marked.setOptions({
  breaks: true,
  gfm: true,
  highlight: (code, lang) => {
    if (lang && hljs.getLanguage(lang)) {
      return hljs.highlight(code, { language: lang }).value;
    }
    return hljs.highlightAuto(code).value;
  }
});

// ── 탭 파싱: "# 📹 영상 N" 또는 "# 🗂️ 통합 요약" 기준으로 분리 ──
function parseTabs(md) {
  // YAML frontmatter 제거
  const noFront = md.replace(/^---[\s\S]*?---\n/, '');

  // h1 기준으로 분리 (제목 줄 + 첫 h1 포함)
  const parts = noFront.split(/\n(?=# )/);
  const tabs = [];

  parts.forEach(part => {
    const titleMatch = part.match(/^# (.+)/);
    if (!titleMatch) return;

    const rawTitle = titleMatch[1].trim();

    // 첫 번째 파트(앱 전체 소개 + 영상목록)는 "홈"으로
    if (rawTitle.includes('기술노트 with 알렉') || rawTitle.includes('바이브코딩 시리즈')) {
      tabs.push({ id: 'home', label: '🏠 홈', title: rawTitle, content: part });
      return;
    }

    // 📹 영상 N — ... 형태
    const videoMatch = rawTitle.match(/📹\s*(영상\s*\d+)/);
    if (videoMatch) {
      const label = videoMatch[1].replace(/\s+/, '');
      tabs.push({ id: label, label: '📹 ' + label, title: rawTitle, content: part });
      return;
    }

    // 🗂️ 통합 요약
    if (rawTitle.includes('통합 요약') || rawTitle.includes('🗂️')) {
      tabs.push({ id: 'summary', label: '🗂️ 요약', title: rawTitle, content: part });
      return;
    }

    // 기타 (Git 명령어 섹션 등 — 앞 탭에 병합)
    if (tabs.length > 0) {
      tabs[tabs.length - 1].content += '\n' + part;
    }
  });

  return tabs;
}

// ── 섹션(h2) 추출 ──
function extractSections(content) {
  const matches = [...content.matchAll(/^## (.+)$/gm)];
  return matches.map(m => m[1].trim());
}

// ── 전역 상태 ──
let tabs = [];
let currentTabIdx = 0;
let bookmarks = JSON.parse(localStorage.getItem('vibe-bm') || '[]');
let isDark = localStorage.getItem('vibe-theme') !== 'light';

// ── 초기화 ──
function init() {
  tabs = parseTabs(MARKDOWN_CONTENT);
  applyTheme();
  buildTabBar();
  buildToc();
  renderTab(0);
  bindEvents();

  // Service Worker 등록
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

// ── 테마 ──
function applyTheme() {
  document.body.className = isDark ? 'dark' : 'light';
  document.getElementById('btn-theme').textContent = isDark ? '☀️' : '🌙';
  localStorage.setItem('vibe-theme', isDark ? 'dark' : 'light');
}

function toggleTheme() {
  isDark = !isDark;
  applyTheme();
}

// ── 탭바 빌드 ──
function buildTabBar() {
  const bar = document.getElementById('tab-bar');
  bar.innerHTML = '';
  tabs.forEach((tab, i) => {
    const btn = document.createElement('button');
    btn.className = 'tab-btn' + (i === 0 ? ' active' : '');
    btn.textContent = tab.label;
    btn.addEventListener('click', () => renderTab(i));
    bar.appendChild(btn);
  });
}

// ── 탭 렌더 ──
function renderTab(idx) {
  currentTabIdx = idx;

  // 탭 버튼 active 처리
  document.querySelectorAll('.tab-btn').forEach((btn, i) => {
    btn.classList.toggle('active', i === idx);
  });
  // 활성 탭이 보이도록 스크롤
  const activeBtn = document.querySelectorAll('.tab-btn')[idx];
  if (activeBtn) activeBtn.scrollIntoView({ inline: 'center', behavior: 'smooth' });

  const tab = tabs[idx];
  const html = marked.parse(tab.content);

  const area = document.getElementById('content-area');
  area.innerHTML = `<div class="md-body" id="md-body">${html}</div>`;
  area.scrollTop = 0;

  // 코드 하이라이팅
  area.querySelectorAll('pre code').forEach(el => hljs.highlightElement(el));

  // 각 h2 섹션에 북마크 버튼 삽입
  injectBookmarkButtons(tab);

  // TOC active 업데이트
  updateTocActive(idx);
}

// ── 북마크 버튼 삽입 ──
function injectBookmarkButtons(tab) {
  const body = document.getElementById('md-body');
  if (!body) return;
  body.querySelectorAll('h2').forEach(h2 => {
    const sectionTitle = h2.textContent.trim();
    const bmKey = tab.id + '::' + sectionTitle;
    const isSaved = bookmarks.some(b => b.key === bmKey);

    const btn = document.createElement('button');
    btn.className = 'section-bm-btn' + (isSaved ? ' saved' : '');
    btn.innerHTML = isSaved ? '🔖 저장됨' : '+ 북마크';
    btn.addEventListener('click', () => toggleBookmark(bmKey, tab.label, sectionTitle, btn));
    h2.parentNode.insertBefore(btn, h2.nextSibling);
  });
}

// ── 북마크 토글 ──
function toggleBookmark(key, tabLabel, sectionTitle, btn) {
  const idx = bookmarks.findIndex(b => b.key === key);
  if (idx >= 0) {
    bookmarks.splice(idx, 1);
    btn.className = 'section-bm-btn';
    btn.innerHTML = '+ 북마크';
  } else {
    bookmarks.push({ key, tabLabel, sectionTitle, savedAt: Date.now() });
    btn.className = 'section-bm-btn saved';
    btn.innerHTML = '🔖 저장됨';
  }
  localStorage.setItem('vibe-bm', JSON.stringify(bookmarks));
}

// ── 목차(TOC) 빌드 ──
function buildToc() {
  const list = document.getElementById('toc-list');
  list.innerHTML = '';
  tabs.forEach((tab, i) => {
    // 탭 제목
    const tabEl = document.createElement('div');
    tabEl.className = 'toc-tab' + (i === 0 ? ' active' : '');
    tabEl.textContent = tab.label;
    tabEl.addEventListener('click', () => { renderTab(i); closeToc(); });
    list.appendChild(tabEl);

    // h2 섹션
    extractSections(tab.content).forEach(sec => {
      const item = document.createElement('div');
      item.className = 'toc-item';
      item.textContent = sec;
      item.addEventListener('click', () => {
        renderTab(i);
        closeToc();
        setTimeout(() => scrollToSection(sec), 100);
      });
      list.appendChild(item);
    });
  });
}

function updateTocActive(idx) {
  document.querySelectorAll('.toc-tab').forEach((el, i) => {
    el.classList.toggle('active', i === idx);
  });
}

function scrollToSection(title) {
  const body = document.getElementById('md-body');
  if (!body) return;
  const headers = body.querySelectorAll('h2');
  for (const h of headers) {
    if (h.textContent.trim() === title) {
      h.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
  }
}

// ── TOC 열기/닫기 ──
function openToc() {
  document.getElementById('toc-overlay').classList.remove('hidden');
  document.getElementById('toc-drawer').classList.remove('hidden');
}
function closeToc() {
  document.getElementById('toc-overlay').classList.add('hidden');
  document.getElementById('toc-drawer').classList.add('hidden');
}

// ── 검색 ──
function openSearch() {
  document.getElementById('search-overlay').classList.remove('hidden');
  document.getElementById('search-panel').classList.remove('hidden');
  setTimeout(() => document.getElementById('search-input').focus(), 50);
}
function closeSearch() {
  document.getElementById('search-overlay').classList.add('hidden');
  document.getElementById('search-panel').classList.add('hidden');
  document.getElementById('search-input').value = '';
  document.getElementById('search-results').innerHTML = '';
}

function doSearch(query) {
  const q = query.trim().toLowerCase();
  const resultsEl = document.getElementById('search-results');

  if (!q) { resultsEl.innerHTML = ''; return; }

  const hits = [];
  tabs.forEach((tab, tabIdx) => {
    // h2 섹션별로 쪼개서 검색
    const sections = tab.content.split(/\n(?=## )/);
    sections.forEach(sec => {
      if (sec.toLowerCase().includes(q)) {
        const titleMatch = sec.match(/^## (.+)/m);
        const sectionTitle = titleMatch ? titleMatch[1].trim() : tab.title;

        // 미리보기: 키워드 주변 80자
        const lower = sec.toLowerCase();
        const pos = lower.indexOf(q);
        const start = Math.max(0, pos - 40);
        const snippet = sec.slice(start, start + 120).replace(/[#*`>\-|]/g, '');
        const highlighted = snippet.replace(
          new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'),
          m => `<mark>${m}</mark>`
        );

        hits.push({ tabIdx, tab, sectionTitle, snippet: highlighted });
      }
    });
  });

  if (hits.length === 0) {
    resultsEl.innerHTML = `<div class="search-empty">🔍 "<strong>${query}</strong>" 검색 결과 없음</div>`;
    return;
  }

  resultsEl.innerHTML = hits.slice(0, 30).map((hit, i) => `
    <div class="search-hit" data-tab="${hit.tabIdx}" data-section="${hit.sectionTitle}">
      <div class="search-hit-title">${hit.tab.label} · ${hit.sectionTitle}</div>
      <div class="search-hit-preview">···${hit.snippet}···</div>
    </div>
  `).join('');

  resultsEl.querySelectorAll('.search-hit').forEach(el => {
    el.addEventListener('click', () => {
      const tabIdx = parseInt(el.dataset.tab);
      const section = el.dataset.section;
      closeSearch();
      renderTab(tabIdx);
      setTimeout(() => scrollToSection(section), 150);
    });
  });
}

// ── 북마크 패널 ──
function openBm() {
  renderBmList();
  document.getElementById('bm-overlay').classList.remove('hidden');
  document.getElementById('bm-panel').classList.remove('hidden');
}
function closeBm() {
  document.getElementById('bm-overlay').classList.add('hidden');
  document.getElementById('bm-panel').classList.add('hidden');
}
function renderBmList() {
  const list = document.getElementById('bm-list');
  if (bookmarks.length === 0) {
    list.innerHTML = '<div class="bm-empty">🔖 저장된 북마크가 없어요<br><br>각 섹션의 <strong>+ 북마크</strong> 버튼으로 추가하세요</div>';
    return;
  }
  list.innerHTML = bookmarks.map((bm, i) => `
    <div class="bm-item">
      <div class="bm-icon">📌</div>
      <div class="bm-info">
        <div class="bm-title" data-key="${bm.key}">${bm.tabLabel} · ${bm.sectionTitle}</div>
        <div class="bm-sub">${new Date(bm.savedAt).toLocaleDateString('ko-KR')}</div>
      </div>
      <button class="bm-del" data-idx="${i}" title="삭제">✕</button>
    </div>
  `).join('');

  list.querySelectorAll('.bm-title').forEach(el => {
    el.addEventListener('click', () => {
      const key = el.dataset.key;
      const bm = bookmarks.find(b => b.key === key);
      if (!bm) return;
      const [tabId, section] = key.split('::');
      const tabIdx = tabs.findIndex(t => t.id === tabId);
      if (tabIdx < 0) return;
      closeBm();
      renderTab(tabIdx);
      setTimeout(() => scrollToSection(section), 150);
    });
  });

  list.querySelectorAll('.bm-del').forEach(el => {
    el.addEventListener('click', () => {
      const idx = parseInt(el.dataset.idx);
      bookmarks.splice(idx, 1);
      localStorage.setItem('vibe-bm', JSON.stringify(bookmarks));
      renderBmList();
      // 현재 탭 북마크 버튼 상태도 갱신
      renderTab(currentTabIdx);
    });
  });
}

// ── 이벤트 바인딩 ──
function bindEvents() {
  document.getElementById('btn-toc').addEventListener('click', openToc);
  document.getElementById('btn-search').addEventListener('click', openSearch);
  document.getElementById('btn-bookmark').addEventListener('click', openBm);
  document.getElementById('btn-theme').addEventListener('click', toggleTheme);

  // 검색 입력
  let searchTimer;
  document.getElementById('search-input').addEventListener('input', e => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => doSearch(e.target.value), 200);
  });

  // 키보드 단축키
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { closeToc(); closeSearch(); closeBm(); }
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); openSearch(); }
  });

  // 스와이프 (탭 간 이동)
  let touchStartX = 0;
  const content = document.getElementById('content-area');
  content.addEventListener('touchstart', e => { touchStartX = e.touches[0].clientX; }, { passive: true });
  content.addEventListener('touchend', e => {
    const diff = touchStartX - e.changedTouches[0].clientX;
    if (Math.abs(diff) > 60) {
      if (diff > 0 && currentTabIdx < tabs.length - 1) renderTab(currentTabIdx + 1);
      if (diff < 0 && currentTabIdx > 0) renderTab(currentTabIdx - 1);
    }
  }, { passive: true });
}

// ── 실행 ──
document.addEventListener('DOMContentLoaded', init);
