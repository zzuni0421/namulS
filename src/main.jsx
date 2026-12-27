import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowDownLeft, ArrowLeft, ArrowRight, Bookmark, Check, ChevronDown,
  Clock3, Command, ExternalLink, Globe2, Image as ImageIcon, Menu,
  Moon, Newspaper, Search, Settings2, Sparkles, Sun, Trash2, X
} from "lucide-react";
import brandMark from "./assets/namuls-mark.svg";
import glassOrbit from "./assets/glass-orbit.svg";
import "./styles.css";

const TABS = [
  { id: "web", label: "웹", icon: Globe2 },
  { id: "images", label: "이미지", icon: ImageIcon },
  { id: "news", label: "뉴스", icon: Newspaper },
  { id: "wiki", label: "백과사전", icon: Command }
];

const STORE = {
  history: "namuls-history-v1",
  saved: "namuls-saved-v1",
  theme: "namuls-theme-v1"
};

function readStore(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

function App() {
  const [query, setQuery] = useState("");
  const [activeTab, setActiveTab] = useState("web");
  const [results, setResults] = useState([]);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [history, setHistory] = useState(() => readStore(STORE.history, []));
  const [saved, setSaved] = useState(() => readStore(STORE.saved, []));
  const [theme, setTheme] = useState(() => localStorage.getItem(STORE.theme) || "light");
  const [panel, setPanel] = useState("");
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(STORE.theme, theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem(STORE.history, JSON.stringify(history.slice(0, 20)));
  }, [history]);

  useEffect(() => {
    localStorage.setItem(STORE.saved, JSON.stringify(saved));
  }, [saved]);

  const suggestions = useMemo(() => history.slice(0, 5), [history]);

  async function search(nextQuery = query, nextTab = activeTab) {
    const term = nextQuery.trim();
    if (!term) return;
    setQuery(term);
    setActiveTab(nextTab);
    setSearched(true);
    setLoading(true);
    setError("");
    setPanel("");
    setResults([]);
    setHistory(current => [term, ...current.filter(item => item.toLowerCase() !== term.toLowerCase())].slice(0, 20));

    try {
      let data = [];
      if (nextTab === "news") {
        const url = new URL("https://api.gdeltproject.org/api/v2/doc/doc");
        url.search = new URLSearchParams({
          query: term,
          mode: "ArtList",
          format: "json",
          maxrecords: "18",
          sort: "DateDesc"
        });
        const response = await fetch(url);
        if (!response.ok) throw new Error("뉴스 검색 서버에 연결하지 못했습니다.");
        const json = await response.json();
        data = (json.articles || []).map((item, index) => ({
          id: item.url || String(index),
          title: item.title || "제목 없음",
          description: [item.domain, item.seendate ? formatDate(item.seendate) : ""].filter(Boolean).join(" · "),
          url: item.url,
          image: item.socialimage || "",
          source: item.domain || "News",
          date: item.seendate || ""
        }));
      } else if (nextTab === "images") {
        const url = new URL("https://commons.wikimedia.org/w/api.php");
        url.search = new URLSearchParams({
          action: "query",
          generator: "search",
          gsrsearch: term + " filetype:bitmap",
          gsrnamespace: "6",
          gsrlimit: "24",
          prop: "imageinfo",
          iiprop: "url|extmetadata",
          iiurlwidth: "560",
          format: "json",
          origin: "*"
        });
        const response = await fetch(url);
        if (!response.ok) throw new Error("이미지 검색 서버에 연결하지 못했습니다.");
        const json = await response.json();
        data = Object.values(json.query?.pages || {}).map(item => {
          const info = item.imageinfo?.[0] || {};
          return {
            id: item.pageid,
            title: item.title.replace("File:", ""),
            description: info.extmetadata?.ImageDescription?.value?.replace(/<[^>]*>/g, "") || "Wikimedia Commons",
            url: info.descriptionurl || info.url,
            image: info.thumburl || info.url,
            source: "Wikimedia Commons"
          };
        }).filter(item => item.image);
      } else {
        const url = new URL("https://en.wikipedia.org/w/api.php");
        url.search = new URLSearchParams({
          action: "query",
          list: "search",
          srsearch: term,
          srlimit: "18",
          format: "json",
          origin: "*"
        });
        const response = await fetch(url);
        if (!response.ok) throw new Error("검색 서버에 연결하지 못했습니다.");
        const json = await response.json();
        data = (json.query?.search || []).map(item => ({
          id: item.pageid,
          title: item.title,
          description: item.snippet?.replace(/<[^>]*>/g, "") || "문서 요약을 확인해 보세요.",
          url: "https://en.wikipedia.org/wiki/" + encodeURIComponent(item.title.replace(/ /g, "_")),
          image: "",
          source: "Wikipedia"
        }));
        if (nextTab === "web") {
          data = data.map(item => ({
            ...item,
            description: item.description + " · Wikipedia에서 제공하는 검색 결과"
          }));
        }
      }
      setResults(data);
      if (!data.length) setError("검색 결과가 없습니다. 다른 검색어로 다시 시도해 보세요.");
    } catch (err) {
      setError(err.message || "검색 중 문제가 발생했습니다.");
    } finally {
      setLoading(false);
    }
  }

  function formatDate(value) {
    if (!value) return "";
    const date = new Date(value.slice(0, 4) + "-" + value.slice(4, 6) + "-" + value.slice(6, 8));
    return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("ko-KR");
  }

  function toggleSaved(item) {
    setSaved(current => current.some(entry => entry.id === item.id)
      ? current.filter(entry => entry.id !== item.id)
      : [item, ...current]);
  }

  const isSaved = item => saved.some(entry => entry.id === item.id);

  function resetHome() {
    setSearched(false);
    setResults([]);
    setError("");
    setQuery("");
    setPanel("");
  }

  return (
    <main className="app-shell">
      <div className="ambient ambient-one" />
      <div className="ambient ambient-two" />
      <header className="topbar">
        <button className="brand" onClick={resetHome} aria-label="namulS 홈으로">
          <img src={brandMark} alt="" className="brand-mark" />
          <span>namul<span className="brand-s">S</span></span>
        </button>
        <div className="top-actions">
          <button className="icon-button desktop-action" onClick={() => setPanel(panel === "saved" ? "" : "saved")} aria-label="저장한 항목">
            <Bookmark size={18} />
          </button>
          <button className="icon-button" onClick={() => setTheme(theme === "light" ? "dark" : "light")} aria-label="테마 변경">
            {theme === "light" ? <Moon size={18} /> : <Sun size={18} />}
          </button>
          <button className="icon-button mobile-menu" onClick={() => setPanel(panel === "menu" ? "" : "menu")} aria-label="메뉴">
            <Menu size={19} />
          </button>
          <span className="top-divider" />
          <span className="top-caption">SEARCH ENGINE</span>
        </div>
      </header>

      <section className={`hero ${searched ? "hero-compact" : ""}`}>
        {!searched && <img className="hero-art" src={glassOrbit} alt="" />}
        <div className="hero-content">
          {!searched && <div className="eyebrow"><span className="eyebrow-line" /> A CLEARER WAY TO EXPLORE</div>}
          <h1>{searched ? "검색 결과" : <>Search <span>beyond.</span></>}</h1>
          {!searched && <p className="hero-subtitle">궁금한 모든 것, 새로운 시선으로 발견하다.</p>}
          <form className={`search-box ${focused ? "search-focused" : ""}`} onSubmit={event => { event.preventDefault(); search(); }}>
            <Search className="search-symbol" size={21} strokeWidth={1.8} />
            <input
              value={query}
              onChange={event => setQuery(event.target.value)}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              placeholder="무엇이든 검색해 보세요"
              aria-label="검색어"
            />
            {query && <button type="button" className="clear-query" onClick={() => setQuery("")} aria-label="검색어 지우기"><X size={16} /></button>}
            <button type="submit" className="search-submit" disabled={!query.trim() || loading}>
              <span>검색</span><ArrowRight size={17} />
            </button>
          </form>
          {!searched && (
            <div className="search-hints">
              <span>추천 검색</span>
              {["인공지능", "우주 탐사", "디자인 트렌드"].map(term => (
                <button key={term} onClick={() => search(term, "web")}>{term}</button>
              ))}
            </div>
          )}
        </div>
      </section>

      {searched && (
        <section className="results-section">
          <div className="results-toolbar">
            <div className="tabs" role="tablist" aria-label="검색 유형">
              {TABS.map(tab => {
                const Icon = tab.icon;
                return <button key={tab.id} role="tab" aria-selected={activeTab === tab.id} className={activeTab === tab.id ? "tab active" : "tab"} onClick={() => search(query, tab.id)}>
                  <Icon size={16} strokeWidth={1.8} /><span>{tab.label}</span>
                </button>;
              })}
            </div>
            <span className="result-label">{loading ? "검색 중" : results.length ? `${results.length}개의 결과` : "검색 결과"}</span>
          </div>

          {loading && <div className="loading-state"><span className="loader" /><p>더 나은 결과를 찾고 있어요.</p></div>}
          {!loading && error && <div className="empty-state"><div className="empty-icon"><Search size={22} /></div><h3>결과를 찾지 못했어요</h3><p>{error}</p></div>}

          {!loading && results.length > 0 && activeTab === "images" && (
            <div className="image-grid">
              {results.map(item => <article className="image-card" key={item.id}>
                <a href={item.url} target="_blank" rel="noreferrer" className="image-link">
                  <img src={item.image} alt={item.title} loading="lazy" />
                </a>
                <div className="image-card-footer"><span title={item.title}>{item.title}</span><button className={isSaved(item) ? "save-button saved" : "save-button"} onClick={() => toggleSaved(item)} aria-label="즐겨찾기"><Bookmark size={16} fill={isSaved(item) ? "currentColor" : "none"} /></button></div>
              </article>)}
            </div>
          )}

          {!loading && results.length > 0 && activeTab !== "images" && (
            <div className="result-list">
              {results.map(item => <article className="result-card" key={item.id}>
                {item.image && <a className="result-thumb" href={item.url} target="_blank" rel="noreferrer"><img src={item.image} alt="" loading="lazy" /></a>}
                <div className="result-copy">
                  <div className="result-source">{item.source}</div>
                  <a className="result-title" href={item.url} target="_blank" rel="noreferrer">{item.title}<ExternalLink size={14} /></a>
                  <p>{item.description}</p>
                  <span className="result-url">{item.url}</span>
                </div>
                <button className={isSaved(item) ? "save-button saved" : "save-button"} onClick={() => toggleSaved(item)} aria-label="즐겨찾기"><Bookmark size={17} fill={isSaved(item) ? "currentColor" : "none"} /></button>
              </article>)}
            </div>
          )}
          <div className="source-note">검색 결과는 공개 데이터 소스에서 제공됩니다. 결과의 원문과 정확성은 각 제공 사이트에서 확인해 주세요.</div>
        </section>
      )}

      {!searched && (
        <section className="home-lower">
          <div className="lower-heading"><span>YOUR DISCOVERY SPACE</span><span className="lower-rule" /></div>
          <div className="feature-grid">
            <button className="feature-card" onClick={() => { setActiveTab("web"); document.querySelector(".search-box input")?.focus(); }}>
              <div className="feature-icon blue"><Globe2 size={19} /></div><div><strong>넓게 탐색하기</strong><p>새로운 관점과 지식을 발견하세요.</p></div><ArrowRight size={17} className="feature-arrow" />
            </button>
            <button className="feature-card" onClick={() => { setActiveTab("images"); document.querySelector(".search-box input")?.focus(); }}>
              <div className="feature-icon violet"><ImageIcon size={19} /></div><div><strong>이미지 둘러보기</strong><p>시각적인 영감과 자료를 찾아보세요.</p></div><ArrowRight size={17} className="feature-arrow" />
            </button>
            <button className="feature-card" onClick={() => { setActiveTab("news"); document.querySelector(".search-box input")?.focus(); }}>
              <div className="feature-icon cyan"><Newspaper size={19} /></div><div><strong>새로운 소식</strong><p>관심 있는 주제의 최신 뉴스를 확인하세요.</p></div><ArrowRight size={17} className="feature-arrow" />
            </button>
          </div>
          {suggestions.length > 0 && <div className="recent-block"><div className="recent-title"><Clock3 size={15} /><span>최근 검색</span><button onClick={() => setHistory([])}>기록 지우기</button></div><div className="recent-chips">{suggestions.map(item => <button key={item} onClick={() => search(item, "web")}><ArrowDownLeft size={14} />{item}</button>)}</div></div>}
        </section>
      )}

      {panel === "saved" && <div className="panel-backdrop" onClick={() => setPanel("")}>
        <aside className="side-panel" onClick={event => event.stopPropagation()}>
          <div className="panel-head"><div><span className="panel-kicker">YOUR LIBRARY</span><h2>저장한 항목</h2></div><button className="icon-button" onClick={() => setPanel("")}><X size={18} /></button></div>
          {saved.length ? <div className="saved-list">{saved.map(item => <div className="saved-item" key={item.id}><div><a href={item.url} target="_blank" rel="noreferrer">{item.title}</a><p>{item.source || "namulS"}</p></div><button className="icon-button small" onClick={() => toggleSaved(item)} aria-label="삭제"><Trash2 size={16} /></button></div>)}</div> : <div className="panel-empty"><Bookmark size={24} /><p>아직 저장한 항목이 없습니다.</p><span>검색 결과에서 북마크를 눌러 보관할 수 있어요.</span></div>}
        </aside>
      </div>}

      {panel === "menu" && <div className="mobile-popover"><button onClick={() => setPanel("saved")}><Bookmark size={17} />저장한 항목</button><button onClick={() => setTheme(theme === "light" ? "dark" : "light")}>{theme === "light" ? <Moon size={17} /> : <Sun size={17} />}테마 변경</button></div>}

      <footer className="footer"><div className="footer-brand"><img src={brandMark} alt="" />namulS</div><span>Search beyond.</span><span className="footer-copy">© 2026 namulS. Made for discovery.</span></footer>
    </main>
  );
}

createRoot(document.getElementById("root")).render(<App />);