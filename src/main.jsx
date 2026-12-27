import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowDownLeft, ArrowRight, Bookmark, Clock3, Command, Copy, Check, ExternalLink, Eye, Globe, Bot, Network, Compass, History, Plus,
  Globe2, Image as ImageIcon, MapPin, Menu, Moon, Newspaper, Search, Settings, Sun, Trash2, X, Youtube, Layers, SlidersHorizontal, Sparkles, ArrowUpRight
} from "lucide-react";
import brandMark from "./assets/namuls-mark.svg";
import glassOrbit from "./assets/glass-orbit.svg";
import "./styles.css";

const TABS = [
  { id: "all", label: "통합", icon: Layers },
  { id: "web", label: "웹", icon: Globe2 },
  { id: "images", label: "이미지", icon: ImageIcon },
  { id: "news", label: "뉴스", icon: Newspaper },
  { id: "videos", label: "동영상", icon: Youtube },
  { id: "map", label: "지도", icon: MapPin },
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

function renderInlineMarkdown(text, keyPrefix = "md") {
  const pattern = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|_[^_]+_|\x60[^\x60]+\x60|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g;
  const parts = String(text).split(pattern);
  return parts.map((part, index) => {
    if (!part) return null;
    const key = keyPrefix + "-" + index;
    if ((part.startsWith("**") && part.endsWith("**")) || (part.startsWith("__") && part.endsWith("__"))) return <strong key={key}>{part.slice(2, -2)}</strong>;
    if ((part.startsWith("*") && part.endsWith("*")) || (part.startsWith("_") && part.endsWith("_"))) return <em key={key}>{part.slice(1, -1)}</em>;
    if (part.startsWith("`") && part.endsWith("`")) return <code key={key}>{part.slice(1, -1)}</code>;
    const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
    if (link) return <a key={key} href={link[2]} target="_blank" rel="noreferrer">{link[1]}</a>;
    return part;
  });
}

function MarkdownAnswer({ content }) {
  const lines = String(content || "").replace(/\r/g, "").split("\n");
  const blocks = [];
  let paragraph = [];
  let list = [];
  let listType = "";
  let code = [];
  let inCode = false;

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push({ type: "p", lines: paragraph });
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list.length) {
      blocks.push({ type: listType, items: list });
      list = [];
      listType = "";
    }
  };

  lines.forEach(line => {
    if (line.trim().startsWith("```")) {
      flushParagraph(); flushList();
      if (inCode) { blocks.push({ type: "code", text: code.join("\n") }); code = []; inCode = false; }
      else inCode = true;
      return;
    }
    if (inCode) { code.push(line); return; }
    const trimmed = line.trim();
    if (!trimmed) { flushParagraph(); flushList(); return; }
    const heading = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (heading) { flushParagraph(); flushList(); blocks.push({ type: "h" + heading[1].length, text: heading[2] }); return; }
    const bullet = trimmed.match(/^[-*+]\s+(.+)$/);
    const numbered = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (bullet || numbered) {
      flushParagraph();
      const type = bullet ? "ul" : "ol";
      if (listType && listType !== type) flushList();
      listType = type;
      list.push(bullet ? bullet[1] : numbered[1]);
      return;
    }
    const quote = trimmed.match(/^>\s?(.*)$/);
    if (quote) { flushParagraph(); flushList(); blocks.push({ type: "quote", text: quote[1] }); return; }
    if (/^---+$/.test(trimmed)) { flushParagraph(); flushList(); blocks.push({ type: "hr" }); return; }
    flushList();
    paragraph.push(trimmed);
  });
  flushParagraph(); flushList();
  if (inCode && code.length) blocks.push({ type: "code", text: code.join("\n") });

  return <div className="markdown-answer">{blocks.map((block, index) => {
    const key = "block-" + index;
    if (block.type === "p") return <p key={key}>{block.lines.map((line, i) => <React.Fragment key={i}>{i > 0 && <br />}{renderInlineMarkdown(line, key + "-" + i)}</React.Fragment>)}</p>;
    if (/^h[1-4]$/.test(block.type)) { const Tag = block.type; return <Tag key={key}>{renderInlineMarkdown(block.text, key)}</Tag>; }
    if (block.type === "ul" || block.type === "ol") { const Tag = block.type; return <Tag key={key}>{block.items.map((item, i) => <li key={i}>{renderInlineMarkdown(item, key + "-" + i)}</li>)}</Tag>; }
    if (block.type === "quote") return <blockquote key={key}>{renderInlineMarkdown(block.text, key)}</blockquote>;
    if (block.type === "code") return <pre key={key}><code>{block.text}</code></pre>;
    return <hr key={key} />;
  })}</div>;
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
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [safeSearch, setSafeSearch] = useState(() => localStorage.getItem("namuls-safe-search") !== "false");
  const [openNewTab, setOpenNewTab] = useState(() => localStorage.getItem("namuls-new-tab") !== "false");
  const [sortMode, setSortMode] = useState("relevance");
  const [dateRange, setDateRange] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [compactView, setCompactView] = useState(false);
  const [hideDuplicates, setHideDuplicates] = useState(true);
  const [domainFilter, setDomainFilter] = useState("");
  const [previewId, setPreviewId] = useState("");
  const [resultFilter, setResultFilter] = useState("");
  const [copiedId, setCopiedId] = useState("");
  const [aiSummary, setAiSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState("");
  const [followupInput, setFollowupInput] = useState("");
  const [followupMessages, setFollowupMessages] = useState([]);
  const [followupLoading, setFollowupLoading] = useState(false);
  const [summaryCopied, setSummaryCopied] = useState(false);
  const [summaryFeedback, setSummaryFeedback] = useState("");
  const [comparison, setComparison] = useState(null);
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [selectedSourceIds, setSelectedSourceIds] = useState([]);
  const [credibilityByUrl, setCredibilityByUrl] = useState({});
  const [credibilityLoading, setCredibilityLoading] = useState("");
  const [trending, setTrending] = useState([]);
  const [trendingLoading, setTrendingLoading] = useState(false);
  const [trendingError, setTrendingError] = useState("");
  const [projects, setProjects] = useState(() => readStore("namuls-projects-v1", []));
  const [activeProjectId, setActiveProjectId] = useState("");
  const [projectName, setProjectName] = useState("");
  const [projectNote, setProjectNote] = useState("");
  const [browserTabs, setBrowserTabs] = useState(() => readStore("namuls-browser-tabs-v1", []));
  const [browserHistory, setBrowserHistory] = useState(() => readStore("namuls-browser-history-v1", []));
  const [browserUrl, setBrowserUrl] = useState("");
  const [agentGoal, setAgentGoal] = useState("");
  const [agentLoading, setAgentLoading] = useState(false);
  const [agentReport, setAgentReport] = useState("");
  const [agentSources, setAgentSources] = useState([]);
  const [graphInsight, setGraphInsight] = useState("");
  const [graphInsightLoading, setGraphInsightLoading] = useState(false);


  useEffect(() => {
    const onKeyDown = event => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); document.querySelector(".search-box input")?.focus(); }
      if (event.key === "Escape") { setFocused(false); setPanel(""); document.activeElement?.blur?.(); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (searched) return;
    let alive = true;
    setTrendingLoading(true);
    fetch("/api/trending").then(r => r.json().then(data => ({ok:r.ok,data}))).then(({ok,data}) => {
      if (!alive) return;
      if (!ok) throw new Error(data.error || "인기 검색어를 불러오지 못했습니다.");
      setTrending(data.trends || []);
    }).catch(err => { if (alive) setTrendingError(err.message); })
      .finally(() => { if (alive) setTrendingLoading(false); });
    return () => { alive = false; };
  }, [searched]);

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
  useEffect(() => {
    localStorage.setItem("namuls-projects-v1", JSON.stringify(projects.slice(0, 30)));
  }, [projects]);
  useEffect(() => { localStorage.setItem("namuls-browser-tabs-v1", JSON.stringify(browserTabs.slice(0, 20))); }, [browserTabs]);
  useEffect(() => { localStorage.setItem("namuls-browser-history-v1", JSON.stringify(browserHistory.slice(0, 100))); }, [browserHistory]);

  const suggestions = useMemo(() => history.slice(0, 8), [history]);
  const quickSuggestions = useMemo(() => {
    const q=query.trim().toLowerCase();
    if(!q) return [];
    const pool=[...history,"나무위키","대한민국","인공지능","날씨","환율","우주 탐사","로블록스","유튜브","네이버"];
    return [...new Set(pool)].filter(x=>x.toLowerCase().includes(q)&&x.toLowerCase()!==q).slice(0,6);
  },[query,history]);
  const autocompleteItems = useMemo(() => {
    const q=query.trim().toLowerCase();
    if(!q) return [];
    const pool=[...history,"나무위키","대한민국","인공지능","날씨","환율","우주 탐사","로블록스","유튜브","네이버"];
    return [...new Set(pool)].filter(x=>x.toLowerCase().includes(q)&&x.toLowerCase()!==q).slice(0,7);
  },[query,history]);
  const [autocompleteIndex,setAutocompleteIndex] = useState(-1);
  function handleSearchKeyDown(event) {
    if(!focused || !autocompleteItems.length) return;
    if(event.key==="ArrowDown"){event.preventDefault();setAutocompleteIndex(i=>(i+1)%autocompleteItems.length);}
    else if(event.key==="ArrowUp"){event.preventDefault();setAutocompleteIndex(i=>(i<=0?autocompleteItems.length-1:i-1));}
    else if(event.key==="Enter" && autocompleteIndex>=0){event.preventDefault();setFocused(false);setAutocompleteIndex(-1);search(autocompleteItems[autocompleteIndex],activeTab);}
  }
  const correctedQuery = useMemo(() => {
    const q=query.trim().toLowerCase();
    const fixes={"나무위키이":"나무위키","나무위기":"나무위키","대하민국":"대한민국","인공지능ㅇ":"인공지능","로블록수":"로블록스","유투브":"유튜브"};
    if(fixes[q]) return fixes[q];
    if(!q || q.includes(" ")) return "";
    const candidates=["나무위키","대한민국","인공지능","날씨","환율","우주탐사","로블록스","유튜브","네이버","구글","검색엔진","챗지피티","마인크래프트","javascript","javascript tutorial","python","youtube","google","wikipedia"];
    const distance=(a,b)=>{
      const row=Array.from({length:b.length+1},(_,i)=>i);
      for(let i=1;i<=a.length;i++){
        let prev=row[0];row[0]=i;
        for(let j=1;j<=b.length;j++){const current=row[j];row[j]=Math.min(row[j]+1,row[j-1]+1,prev+(a[i-1]===b[j-1]?0:1));prev=current;}
      }
      return row[b.length];
    };
    const match=candidates.map(word=>({word,score:distance(q,word.toLowerCase())})).filter(x=>x.word.toLowerCase()!==q&&x.score===1).sort((a,b)=>a.score-b.score)[0];
    return match?.word || "";
  },[query]);
  function words(value = "") { return (String(value).toLowerCase().match(/[가-힣]{2,}|[a-z0-9]{2,}/g)||[]).filter(w=>!["그리고","하지만","대한","관련","정보","검색","소개","에서","으로","하는","있다","위한","the","and","for"].includes(w)); }
  function scoreResult(item, term) {
    const q=String(term||"").toLowerCase().trim();
    const title=String(item.title||"").toLowerCase();
    const desc=String(item.description||"").toLowerCase();
    const tokens=[...new Set(words(q))];
    if (!q) return 0;
    const providerScore=Number(item.score)||0;
    let score=providerScore*0.35;
    if (title===q) score+=58;
    else if (title.startsWith(q)) score+=48;
    else if (title.includes(q)) score+=39;
    if (desc.includes(q)) score+=10;
    let titleHits=0, descHits=0;
    for (const token of tokens) { if (title.includes(token)) titleHits++; if (desc.includes(token)) descHits++; }
    if (tokens.length) {
      score+=(titleHits/tokens.length)*30;
      score+=(descHits/tokens.length)*7;
      if (titleHits===tokens.length) score+=7;
      if (titleHits===0 && descHits<tokens.length) score-=8;
    }
    if (!desc.trim()) score-=4;
    if (title.length>110) score-=4;
    if (title.length<3) score-=12;
    try { if (new URL(item.url).protocol==="https:") score+=1; } catch {}
    return Math.max(0,Math.min(100,Math.round(score)));
  }
  function getResultSignals(item, term) {
    const signals=[]; let host="";
    try { const url=new URL(item.url); host=url.hostname.toLowerCase().replace(/^www\./,"");
      if (url.protocol==="https:") signals.push({label:"HTTPS",detail:"브라우저와 사이트 사이의 연결이 암호화됩니다."});
      else signals.push({label:"HTTP",detail:"암호화되지 않은 연결입니다. 민감한 정보 입력은 피하세요."});
    } catch {}
    if (String(item.description||"").trim()) signals.push({label:"설명 있음",detail:"검색 결과에 설명 문구가 제공됩니다."});
    const raw=item.date||item.publishedAt||"";
    const parsed=Date.parse(/^\d{8}/.test(String(raw))?String(raw).slice(0,4)+"-"+String(raw).slice(4,6)+"-"+String(raw).slice(6,8):raw);
    if (raw && Number.isFinite(parsed)) signals.push({label:"날짜 있음",detail:"검색 결과에 날짜 정보가 표시됩니다. 실제 게시일과 다를 수 있습니다."});
    if (/\.(go\.kr|gov\.kr|ac\.kr|edu)$/i.test(host)) signals.push({label:"기관 도메인",detail:"정부·교육기관 계열 도메인 형식입니다. 사이트의 개별 내용은 별도 확인이 필요합니다."});
    const q=String(term||"").toLowerCase().trim(), title=String(item.title||"").toLowerCase();
    const matched=q && title.includes(q), tokens=[...new Set(words(q))], hits=tokens.filter(token=>title.includes(token)).length;
    const reason=matched?"제목에 검색어가 포함됨":(tokens.length&&hits?("제목에서 검색어 "+hits+"/"+tokens.length+"개 확인"):"설명·검색엔진 점수 등을 종합");
    return {signals,reason};
  }
  function diversifyResults(items) {
    const groups=new Map();
    for (const item of items) {
      const key=item.kind||"web";
      if (!groups.has(key)) groups.set(key,[]);
      groups.get(key).push(item);
    }
    for (const group of groups.values()) group.sort((a,b)=>(b.score||0)-(a.score||0));
    const output=[];
    const kinds=["web","news","videos","wiki"];
    let added=true;
    while(added) {
      added=false;
      for(const kind of kinds) {
        const group=groups.get(kind);
        if(group?.length) { output.push(group.shift()); added=true; }
      }
    }
    return output;
  }
  function uniqueResults(items) { const seen=new Set(); return items.filter(x=>{const k=String(x.url||x.title||x.id).toLowerCase().replace(/^https?:\/\//,"").replace(/www\./,"").replace(/\/$/,"");if(seen.has(k))return false;seen.add(k);return true;}); }
  const relatedTerms=useMemo(()=>{const base=new Set(words(query)),counts=new Map();results.slice(0,24).forEach(x=>words(x.title+" "+(x.description||"").slice(0,100)).forEach(w=>{if(!base.has(w))counts.set(w,(counts.get(w)||0)+1)}));return [...counts].sort((a,b)=>b[1]-a[1]).slice(0,7).map(([w])=>w)},[results,query]);
  const graphData = useMemo(() => {
    const stop = new Set(["그리고","하지만","대한","관련","정보","검색","소개","에서","으로","하는","있다","위한","통해","대한민국","the","and","for","with"]);
    const counts = new Map();
    const docs = uniqueResults(results).slice(0, 35).map(item => [...new Set(words((item.title || "") + " " + (item.description || "").slice(0, 180)).filter(w => !stop.has(w)))].slice(0, 12));
    docs.flat().forEach(word => counts.set(word, (counts.get(word) || 0) + 1));
    const chosen = [...counts].sort((a,b) => b[1]-a[1]).slice(0, 14).map(([id,count]) => ({id,count}));
    const ids = new Set(chosen.map(x=>x.id));
    const edges = new Map();
    docs.forEach(doc => { const terms=doc.filter(x=>ids.has(x)); for(let i=0;i<terms.length;i++) for(let j=i+1;j<terms.length;j++){const key=[terms[i],terms[j]].sort().join("|");edges.set(key,(edges.get(key)||0)+1);} });
    const nodes = chosen.map((node,index) => { const angle=Math.PI*2*index/Math.max(chosen.length,1)-Math.PI/2; const radius=index===0?0:118+(index%3)*18; return {...node,x:230+Math.cos(angle)*radius,y:190+Math.sin(angle)*radius}; });
    return {nodes,edges:[...edges].map(([key,weight])=>({from:key.split("|")[0],to:key.split("|")[1],weight})).filter(e=>e.weight>1)};
  }, [results]);
  const visibleResults=useMemo(()=>{let list=hideDuplicates?uniqueResults(results):[...results];if(activeTab==="all"&&sourceFilter!=="all")list=list.filter(x=>x.kind===sourceFilter);if(domainFilter.trim())list=list.filter(x=>{try{return new URL(x.url).hostname.toLowerCase().includes(domainFilter.trim().toLowerCase().replace(/^@/,""))}catch{return false}});if(resultFilter.trim()){const term=resultFilter.trim().toLowerCase();list=list.filter(x=>(x.title+" "+(x.description||"")+" "+(x.source||"")).toLowerCase().includes(term));}if(dateRange!=="all"){const days=Number(dateRange);const cutoff=Date.now()-days*86400000;list=list.filter(x=>{let raw=String(x.date||x.publishedAt||"");if(/^\d{8}/.test(raw))raw=raw.slice(0,4)+"-"+raw.slice(4,6)+"-"+raw.slice(6,8);const stamp=Date.parse(raw);return Number.isFinite(stamp)&&stamp>=cutoff;});}return sortMode==="latest"?list.sort((a,b)=>new Date(b.date||b.publishedAt||0).getTime()-new Date(a.date||a.publishedAt||0).getTime()):activeTab==="all"?list:list.sort((a,b)=>(b.score||0)-(a.score||0))},[results,activeTab,sourceFilter,sortMode,hideDuplicates,domainFilter,resultFilter,dateRange]);

  async function search(nextQuery = query, nextTab = activeTab, nextPage = 0) {
    const term = nextQuery.trim();
    if (!term) return;
    setQuery(term);
    setActiveTab(nextTab);
    setSearched(true);
    setLoading(true);
    setError("");
    setPanel("");
    setResults([]);
    setAiSummary(null);
    setComparison(null);
    setCredibilityByUrl({});
    setSelectedSourceIds([]);
    setSummaryFeedback("");
    setFollowupMessages([]);
    setFollowupInput("");
    setSummaryError("");
    setPage(nextPage);
    setHasMore(false);
    setHistory(current => [term, ...current.filter(item => item.toLowerCase() !== term.toLowerCase())].slice(0, 20));

    try {
      let data = [];
      if (nextTab === "all") {
        const tasks=await Promise.allSettled([
          fetch("/api/search?q="+encodeURIComponent(term)+"&safe="+(safeSearch?"on":"off")).then(r=>r.json()).then(j=>(j.results||[]).map(x=>({...x,kind:"web"}))),
          fetch("/api/news?q="+encodeURIComponent(term)).then(r=>r.json()).then(j=>(j.articles||[]).map((x,i)=>({id:x.url||"n"+i,title:x.title||"제목 없음",description:x.description||x.domain||"",url:x.url,image:x.socialimage||"",source:x.domain||"뉴스",date:x.seendate||"",kind:"news"}))),
          fetch("/api/videos?q="+encodeURIComponent(term)).then(r=>r.json()).then(j=>(j.videos||[]).map(x=>({...x,kind:"videos"}))),
          fetch("https://ko.wikipedia.org/w/api.php?"+new URLSearchParams({action:"query",list:"search",srsearch:term,srlimit:"10",format:"json",origin:"*"})).then(r=>r.json()).then(j=>(j.query?.search||[]).map(x=>({id:"w"+x.pageid,title:x.title,description:x.snippet?.replace(/<[^>]*>/g,"")||"",url:"https://ko.wikipedia.org/wiki/"+encodeURIComponent(x.title.replace(/ /g,"_")),source:"한국어 위키백과",kind:"wiki"})))
        ]);
        data=tasks.flatMap(t=>t.status==="fulfilled"?t.value:[]);
        if(!data.length)throw new Error("통합 검색 결과를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
      } else if (nextTab === "news") {
        const response = await fetch("/api/news?q=" + encodeURIComponent(term));
        const json = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(json.error || "뉴스 검색 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.");
        }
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
      } else if (nextTab === "web") {
        const response = await fetch("/api/search?q=" + encodeURIComponent(term) + "&page=" + nextPage + "&safe=" + (safeSearch ? "on" : "off"));
        const json = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(json.error || "웹 검색 서버에 연결하지 못했습니다.");
        data = json.results || [];
        setHasMore(Boolean(json.hasMore));
      } else if (nextTab === "videos") {
        const response = await fetch("/api/videos?q=" + encodeURIComponent(term));
        const json = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(json.error || "동영상 검색 서버에 연결하지 못했습니다.");
        data = json.videos || [];
      } else if (nextTab === "map") {
        const response = await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=20&accept-language=ko&q=" + encodeURIComponent(term));
        if (!response.ok) throw new Error("지도 검색 서버에 연결하지 못했습니다.");
        const places = await response.json();
        data = places.map(item => ({
          id: item.place_id,
          title: item.name || item.display_name.split(",")[0],
          description: item.display_name,
          url: "https://www.openstreetmap.org/?mlat=" + item.lat + "&mlon=" + item.lon + "#map=16/" + item.lat + "/" + item.lon,
          image: "",
          source: item.type || item.class || "OpenStreetMap",
          lat: Number(item.lat),
          lon: Number(item.lon)
        }));
      } else {
        const url = new URL("https://ko.wikipedia.org/w/api.php");
        url.search = new URLSearchParams({
          action: "query",
          list: "search",
          srsearch: term,
          srlimit: "18",
          format: "json",
          origin: "*"
        });
        const response = await fetch(url);
        if (!response.ok) throw new Error("백과사전 검색 서버에 연결하지 못했습니다.");
        const json = await response.json();
        data = (json.query?.search || []).map(item => ({
          id: item.pageid,
          title: item.title,
          description: item.snippet?.replace(/<[^>]*>/g, "") || "문서 요약을 확인해 보세요.",
          url: "https://ko.wikipedia.org/wiki/" + encodeURIComponent(item.title.replace(/ /g, "_")),
          image: "",
          source: "한국어 위키백과"
        }));
      }
      const ranked=data.map(item=>({...item,score:scoreResult(item,term)}));
      setResults(nextTab==="all"?diversifyResults(uniqueResults(ranked)):ranked.sort((a,b)=>b.score-a.score));
      setSourceFilter("all");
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

  async function generateSummary() {
    if (!results.length || summaryLoading) return;
    setSummaryLoading(true);
    setSummaryError("");
    setAiSummary(null);
    try {
      const sources = uniqueResults(results).slice(0, 8).map(item => ({ title: item.title, description: item.description, url: item.url, source: item.source || item.kind || "웹" }));
      const response = await fetch("/api/summary", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query, sources }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "AI 요약을 생성하지 못했습니다.");
      setAiSummary(data);
      setSummaryFeedback("");
      setFollowupMessages([]);
    } catch (err) { setSummaryError(err.message || "AI 요약 중 문제가 발생했습니다."); }
    finally { setSummaryLoading(false); }
  }

  async function compareSources() {
    if (!results.length || comparisonLoading) return;
    setComparisonLoading(true);
    setSummaryError("");
    setComparison(null);
    try {
      const sources = uniqueResults(results).slice(0, 8).map(item => ({ title:item.title, description:item.description, url:item.url, source:item.source || item.kind || "웹" }));
      const response = await fetch("/api/summary", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({mode:"compare",query,sources})});
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "출처 비교를 완료하지 못했습니다.");
      setComparison(data);
    } catch (err) { setSummaryError(err.message || "출처 비교 중 문제가 발생했습니다."); }
    finally { setComparisonLoading(false); }
  }

  async function compareSelectedSources() {
    const selected = uniqueResults(results).filter(item => selectedSourceIds.includes(String(item.url || item.id))).slice(0, 8);
    if (selected.length < 2 || comparisonLoading) return;
    setComparisonLoading(true);
    setSummaryError("");
    setComparison(null);
    try {
      const sources = selected.map(item => ({title:item.title,description:item.description,url:item.url,source:item.source || item.kind || "웹"}));
      const response = await fetch("/api/summary",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({mode:"compare",query,sources})});
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "선택한 출처 비교를 완료하지 못했습니다.");
      setComparison(data);
    } catch(err) { setSummaryError(err.message || "선택한 출처 비교 중 문제가 발생했습니다."); }
    finally { setComparisonLoading(false); }
  }

  async function analyzeSource(item) {
    const key=String(item.url||item.id||"");
    if (!key || credibilityLoading) return;
    setCredibilityLoading(key);
    setSummaryError("");
    try {
      const response=await fetch("/api/summary",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({mode:"credibility",query,sources:[{title:item.title,description:item.description,url:item.url,source:item.source||item.kind||"웹"}]})});
      const data=await response.json().catch(()=>({}));
      if(!response.ok) throw new Error(data.error||"출처 분석을 완료하지 못했습니다.");
      setCredibilityByUrl(current=>({...current,[key]:data.answer||"분석 결과가 비어 있습니다."}));
    } catch(err) { setSummaryError(err.message||"출처 분석 중 문제가 발생했습니다."); }
    finally { setCredibilityLoading(""); }
  }

  async function copyAiAnswer() {
    if (!aiSummary?.answer) return;
    try {
      const text = [aiSummary.answer, "", "참고 자료:", ...(aiSummary.sources || []).map(source => "[" + source.number + "] " + source.title + " - " + source.url)].join("\\n");
      await navigator.clipboard.writeText(text);
      setSummaryCopied(true);
      window.setTimeout(() => setSummaryCopied(false), 1800);
    } catch { setSummaryError("답변을 복사하지 못했습니다."); }
  }

  function exportResults() {
    const rows = visibleResults.map(item => [item.title, item.description || "", item.url || "", item.source || "", item.date || item.publishedAt || ""]);
    const escapeCsv = value => '"' + String(value ?? "").replace(/"/g, '""') + '"';
    const csv = ["제목,설명,URL,출처,날짜", ...rows.map(row => row.map(escapeCsv).join(","))].join("\\r\\n");
    const blob = new Blob(["\\uFEFF" + csv], { type:"text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "namulS-" + (query || "search").replace(/[^a-zA-Z0-9가-힣_-]/g, "_").slice(0,40) + ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function exportResearchReport() {
    const analyzed = results.filter(item => credibilityByUrl[String(item.url || item.id)]);
    if (!aiSummary?.answer && !comparison?.answer && !analyzed.length) return;
    const stamp = new Date().toLocaleString("ko-KR");
    const lines = [
      "# namulS AI 검색 조사 보고서",
      "",
      "- 검색어: " + query,
      "- 생성일: " + stamp,
      "- 안내: AI 분석은 검색 결과의 제목·설명 등 제공된 정보에 기반하며, 사실 확정이나 원문 검증을 대신하지 않습니다.",
      ""
    ];
    if (aiSummary?.answer) lines.push("## AI 검색 요약", "", aiSummary.answer, "");
    if (comparison?.answer) lines.push("## 출처 비교", "", comparison.answer, "");
    if (analyzed.length) {
      lines.push("## 개별 출처 점검", "");
      analyzed.forEach((item, index) => {
        lines.push("### " + (index + 1) + ". " + (item.title || "제목 없음"), "", "- URL: " + (item.url || ""), "", credibilityByUrl[String(item.url || item.id)], "");
      });
    }
    lines.push("## 검색 결과 자료", "");
    results.forEach((item, index) => {
      lines.push((index + 1) + ". [" + (item.title || "제목 없음") + "](" + (item.url || "") + ")");
      if (item.description) lines.push("   - " + item.description.replace(/\s+/g, " "));
      lines.push("");
    });
    const blob = new Blob(["\uFEFF" + lines.join("\n")], {type:"text/markdown;charset=utf-8"});
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "namulS-report-" + (query || "search").replace(/[^a-zA-Z0-9가-힣_-]/g, "_").slice(0,40) + ".md";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function askFollowup(event) {
    event.preventDefault();
    const question = followupInput.trim();
    if (!question || followupLoading || !aiSummary) return;
    const next = [...followupMessages, {role:"user",content:question}].slice(-8);
    setFollowupMessages(next); setFollowupInput(""); setFollowupLoading(true); setSummaryError("");
    try {
      const response = await fetch("/api/summary", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({mode:"followup",query,question,answer:aiSummary.answer,messages:next,sources:aiSummary.sources||[]})});
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "후속 답변을 생성하지 못했습니다.");
      setFollowupMessages(current => [...current,{role:"assistant",content:data.answer}].slice(-8));
    } catch (err) {
      setFollowupMessages(current => current.filter((item,index) => !(item.role==="user" && index===current.length-1)));
      setFollowupInput(question); setSummaryError(err.message || "후속 질문 중 문제가 발생했습니다.");
    } finally { setFollowupLoading(false); }
  }

  async function copyResultLink(item) {
    try { await navigator.clipboard.writeText(item.url); setCopiedId(String(item.id)); window.setTimeout(() => setCopiedId(""), 1600); }
    catch { setError("링크를 복사하지 못했습니다. 브라우저의 주소창에서 복사해 주세요."); }
  }

  function toggleSaved(item) {
    setSaved(current => current.some(entry => entry.id === item.id)
      ? current.filter(entry => entry.id !== item.id)
      : [item, ...current]);
  }

  const isSaved = item => saved.some(entry => entry.id === item.id);

  function saveResearchProject() {
    if (!query.trim() || !results.length) return;
    const now = new Date().toISOString();
    const project = {
      id: activeProjectId || ("project-" + Date.now() + "-" + Math.random().toString(36).slice(2,7)),
      name: (projectName.trim() || query.trim()).slice(0,80),
      query, activeTab, results: results.slice(0,60), aiSummary, comparison,
      credibilityByUrl, note: projectNote.slice(0,5000),
      createdAt: projects.find(item=>item.id===activeProjectId)?.createdAt || now, updatedAt: now
    };
    setProjects(current => [project,...current.filter(item=>item.id!==project.id)].slice(0,30));
    setActiveProjectId(project.id); setProjectName(project.name); setPanel("projects");
  }
  function openResearchProject(project) {
    setActiveProjectId(project.id); setProjectName(project.name || project.query || "");
    setProjectNote(project.note || ""); setQuery(project.query || "");
    setActiveTab(project.activeTab || "web"); setResults(project.results || []);
    setAiSummary(project.aiSummary || null); setComparison(project.comparison || null);
    setCredibilityByUrl(project.credibilityByUrl || {}); setSelectedSourceIds([]);
    setSearched(true); setLoading(false); setError(""); setSummaryError(""); setPanel("");
    window.scrollTo({top:0,behavior:"smooth"});
  }
  function deleteResearchProject(id) {
    setProjects(current=>current.filter(project=>project.id!==id));
    if (activeProjectId===id) { setActiveProjectId(""); setProjectName(""); setProjectNote(""); }
  }
  function addBrowserTab(item) {
    if (!item?.url || !/^https?:\/\//i.test(item.url)) return;
    const tab={id:"tab-"+Date.now()+"-"+Math.random().toString(36).slice(2,6),title:String(item.title||item.url).slice(0,120),url:item.url,addedAt:new Date().toISOString()};
    setBrowserTabs(current=>[tab,...current.filter(x=>x.url!==tab.url)].slice(0,20));
    setBrowserHistory(current=>[{title:tab.title,url:tab.url,visitedAt:new Date().toISOString()},...current.filter(x=>x.url!==tab.url)].slice(0,100));
    setPanel("browser");
  }
  function addBrowserUrl(event) {
    event.preventDefault(); let url=browserUrl.trim(); if(!url)return;
    if(!/^https?:\/\//i.test(url))url="https://"+url;
    try { const parsed=new URL(url); if(!["http:","https:"].includes(parsed.protocol))throw new Error(); addBrowserTab({title:parsed.hostname,url:parsed.href});setBrowserUrl(""); }
    catch { setSummaryError("올바른 웹 주소를 입력해 주세요."); }
  }
  function launchBrowserTab(tab) {
    if(!tab?.url)return;
    setBrowserHistory(current=>[{title:tab.title,url:tab.url,visitedAt:new Date().toISOString()},...current.filter(x=>x.url!==tab.url)].slice(0,100));
    window.open(tab.url,"_blank","noopener,noreferrer");
  }
  async function analyzeGraph() {
    if(!results.length||graphInsightLoading)return;
    setGraphInsightLoading(true);setGraphInsight("");
    try {
      const sources=uniqueResults(results).slice(0,8).filter(x=>x.url).map(x=>({title:x.title,description:x.description,url:x.url,source:x.source||x.kind||"웹"}));
      const response=await fetch("/api/summary",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({mode:"graph",query,sources})});
      const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"관계 분석을 완료하지 못했습니다.");
      setGraphInsight(data.answer||"분석 결과가 없습니다.");
    } catch(err){setGraphInsight("분석 오류: "+(err.message||"다시 시도해 주세요."));}
    finally{setGraphInsightLoading(false);}
  }
  async function runAgent(event) {
    event.preventDefault(); const goal=agentGoal.trim(); if(!goal||agentLoading)return;
    setAgentLoading(true);setAgentReport("");setAgentSources([]);
    try {
      const goalLower=goal.toLowerCase(), queryLower=query.trim().toLowerCase();
      const seed=queryLower&&(goalLower.includes(queryLower)||queryLower.includes(goalLower))?uniqueResults(results).slice(0,5):[];
      const gathered=[...seed];
      const expansions=seed.length?relatedTerms.slice(0,3).map(term=>goal+" "+term):[...new Set(words(goal))].slice(0,3).map(term=>goal+" "+term);
      const terms=[...new Set([goal,...expansions])].slice(0,4);
      for(const term of terms.slice(seed.length?1:0)){const response=await fetch("/api/search?q="+encodeURIComponent(term)+"&safe="+(safeSearch?"on":"off"));if(!response.ok)continue;const data=await response.json().catch(()=>({}));gathered.push(...(data.results||[]));}
      const unique=uniqueResults(gathered).filter(x=>x.url&&/^https?:\/\//i.test(x.url)).slice(0,8);
      if(!unique.length)throw new Error("조사할 검색 자료를 찾지 못했습니다. 먼저 검색을 실행하거나 다른 목표를 입력해 주세요.");
      const response=await fetch("/api/summary",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({mode:"agent",query:goal,sources:unique.map(x=>({title:x.title,description:x.description,url:x.url,source:x.source||x.kind||"웹"}))})});
      const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"AI 에이전트 보고서를 만들지 못했습니다.");
      setAgentReport(data.answer||"보고서가 비어 있습니다.");setAgentSources(data.sources||[]);
    } catch(err){setAgentReport("오류: "+(err.message||"조사를 완료하지 못했습니다."));}
    finally{setAgentLoading(false);}
  }
  function exportAgentReport() {
    if(!agentReport)return;
    const content=["# namulS AI 에이전트 조사 보고서","","목표: "+agentGoal,"생성: "+new Date().toLocaleString("ko-KR"),"",agentReport,"","## 참고 자료",...agentSources.map(x=>"- ["+x.title+"]("+x.url+")")].join("\n");
    const url=URL.createObjectURL(new Blob(["\uFEFF"+content],{type:"text/markdown;charset=utf-8"}));
    const link=document.createElement("a");link.href=url;link.download="namulS-agent-report.md";link.click();URL.revokeObjectURL(url);
  }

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
          <button className="icon-button desktop-action" onClick={() => setPanel(panel === "graph" ? "" : "graph")} aria-label="지식 그래프" title="지식 그래프"><Network size={18}/></button>
          <button className="icon-button desktop-action" onClick={() => setPanel(panel === "browser" ? "" : "browser")} aria-label="나만의 브라우저" title="나만의 브라우저"><Compass size={18}/></button>
          <button className="icon-button desktop-action" onClick={() => setPanel(panel === "agent" ? "" : "agent")} aria-label="AI 에이전트" title="AI 에이전트"><Bot size={18}/></button>
          <button className="icon-button desktop-action" onClick={() => setPanel(panel === "projects" ? "" : "projects")} aria-label="리서치 워크스페이스" title="리서치 워크스페이스"><Layers size={18}/></button>
          <button className="icon-button desktop-action" onClick={() => setPanel(panel === "saved" ? "" : "saved")} aria-label="저장한 항목">
            <Bookmark size={18} />
          </button>
          <button className="icon-button desktop-action" onClick={() => setPanel(panel === "settings" ? "" : "settings")} aria-label="검색 설정"><Settings size={18} /></button>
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
              onChange={event => {setQuery(event.target.value);setAutocompleteIndex(-1);}}
              onKeyDown={handleSearchKeyDown}
              onFocus={() => setFocused(true)}
              onBlur={() => {setFocused(false);setAutocompleteIndex(-1);}}
              placeholder="무엇이든 검색해 보세요"
              aria-label="검색어"
            />
            {query && <button type="button" className="clear-query" onClick={() => setQuery("")} aria-label="검색어 지우기"><X size={16} /></button>}
            <button type="submit" className="search-submit" disabled={!query.trim() || loading}>
              <span>검색</span><ArrowRight size={17} />
            </button>
          </form>
          {focused && autocompleteItems.length > 0 && (
            <div className="suggestion-popover" role="listbox" aria-label="검색어 자동완성">
              <div className="suggestion-label">검색어 추천 · ↑↓ 이동 / Enter 선택</div>
              {autocompleteItems.map((item,index)=>(
                <button key={item} type="button" role="option" aria-selected={autocompleteIndex===index} className={autocompleteIndex===index?"active-suggestion":""} onMouseDown={event=>event.preventDefault()} onMouseEnter={()=>setAutocompleteIndex(index)} onClick={()=>{setFocused(false);setAutocompleteIndex(-1);search(item,activeTab);}}>
                  <Search size={14}/><span>{item}</span><ArrowDownLeft size={14}/>
                </button>
              ))}
            </div>
          )}
          {!searched && (
            <section className="trending-panel">
              <div className="trending-heading"><div><strong>실시간 인기 검색어</strong><span>Google Trends 대한민국 급상승 검색어</span></div><button onClick={() => {setTrendingLoading(true);fetch("/api/trending?refresh=1").then(r=>r.json()).then(d=>setTrending(d.trends||[])).catch(()=>setTrendingError("인기 검색어를 불러오지 못했습니다.")).finally(()=>setTrendingLoading(false));}} disabled={trendingLoading} aria-label="새로고침"><Clock3 size={14}/></button></div>
              {trendingLoading ? <p className="trending-state">인기 검색어를 불러오는 중...</p> : trending.length ? <div className="trending-list">{trending.slice(0,10).map((item,index)=><button key={item.query} onClick={()=>search(item.query,"web")}><span className={index<3?"trending-rank top-rank":"trending-rank"}>{index+1}</span><strong>{item.query}</strong>{item.traffic && <small>{item.traffic}</small>}</button>)}</div> : <p className="trending-state">{trendingError || "현재 인기 검색어가 없습니다."}</p>}
            </section>
          )}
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
            <span className="result-label">{loading ? "검색 중" : results.length ? `${visibleResults.length}개의 결과` : "검색 결과"}</span>
          </div>

          {!loading && results.length>0 && <div className="discovery-tools">
            <div className="ai-summary-action"><div><strong><Sparkles size={15}/> AI 검색 분석</strong><span>검색 결과를 요약하거나 출처별 공통점과 차이점을 비교합니다.</span></div><div className="ai-analysis-buttons"><button onClick={generateSummary} disabled={summaryLoading}>{summaryLoading?"분석 중...":aiSummary?"다시 요약":"AI 요약"} <ArrowRight size={14}/></button><button className="compare-sources-button" onClick={compareSources} disabled={comparisonLoading}>{comparisonLoading?"비교 중...":comparison?"다시 비교":"출처 비교"} <Layers size={14}/></button><button className="compare-sources-button selected-compare-button" onClick={compareSelectedSources} disabled={comparisonLoading || selectedSourceIds.length<2}>{comparisonLoading?"비교 중…":`선택 비교 (${selectedSourceIds.length})`} <Check size={14}/></button></div></div>
            <div className="domain-filter"><Globe size={14}/><input value={domainFilter} onChange={e=>setDomainFilter(e.target.value)} placeholder="사이트 필터 (예: namu.wiki, wikipedia.org)"/>{domainFilter&&<button onClick={()=>setDomainFilter("")}>초기화</button>}</div>
            <div className="result-refine"><Search size={14}/><input value={resultFilter} onChange={e=>setResultFilter(e.target.value)} placeholder="현재 결과 안에서 다시 찾기"/>{resultFilter&&<button onClick={()=>setResultFilter("")}>지우기</button>}</div>
            <div className="tool-row"><button className="export-results-button project-save-button" onClick={saveResearchProject} disabled={!query.trim() || !results.length}><Bookmark size={13}/>{activeProjectId?"프로젝트 업데이트":"프로젝트에 저장"}</button><button className="export-results-button" onClick={exportResults} disabled={!visibleResults.length}><ArrowUpRight size={13}/> CSV 내보내기</button><button className="export-results-button" onClick={exportResearchReport} disabled={!aiSummary?.answer && !comparison?.answer && !Object.keys(credibilityByUrl).length}><Sparkles size={13}/> AI 보고서 저장</button><label><Clock3 size={14}/> 기간 <select value={dateRange} onChange={e=>setDateRange(e.target.value)}><option value="all">전체 기간</option><option value="7">최근 7일</option><option value="30">최근 30일</option><option value="365">최근 1년</option></select></label><label><SlidersHorizontal size={14}/> 정렬 <select value={sortMode} onChange={e=>setSortMode(e.target.value)}><option value="relevance">관련도순</option><option value="latest">최신순</option></select></label><label className="toggle-tool"><input type="checkbox" checked={hideDuplicates} onChange={e=>setHideDuplicates(e.target.checked)}/> 중복 숨기기</label><label className="toggle-tool"><input type="checkbox" checked={compactView} onChange={e=>setCompactView(e.target.checked)}/> 간결하게</label></div>
            {activeTab==="all" && <div className="source-filters">{[["all","전체"],["web","웹"],["news","뉴스"],["videos","동영상"],["wiki","백과사전"]].map(([id,label])=><button key={id} className={sourceFilter===id?"selected":""} onClick={()=>setSourceFilter(id)}>{label}</button>)}</div>}
            {correctedQuery && <div className="spelling-suggestion">혹시 <button onClick={()=>search(correctedQuery,activeTab)}>{correctedQuery}</button>을(를) 찾으셨나요?</div>}
            {relatedTerms.length>0 && <div className="related-searches"><span><Sparkles size={14}/> 연관 검색어</span>{relatedTerms.map(w=><button key={w} onClick={()=>search(query+" "+w,activeTab)}>{w}<ArrowUpRight size={12}/></button>)}</div>}
          </div>}
          {comparison && <section className="comparison-card"><div className="comparison-heading"><span><Layers size={16}/> 출처 간 공통점과 차이</span><button onClick={()=>setComparison(null)} aria-label="비교 닫기"><X size={15}/></button></div><div className="comparison-text"><MarkdownAnswer content={comparison.answer}/></div><div className="comparison-sources"><strong>비교에 사용한 자료</strong>{(comparison.sources||[]).map(source=><a key={source.number} href={source.url} target="_blank" rel="noreferrer"><span>[{source.number}]</span> {source.title}<ExternalLink size={12}/></a>)}</div><p className="ai-summary-note">검색 결과의 제목과 설명을 바탕으로 비교한 내용입니다. 원문을 확인해 중요한 사실을 검증하세요.</p></section>}
          {summaryError && <div className="summary-error">{summaryError}</div>}
          {aiSummary && <section className="ai-summary-card"><div className="ai-summary-heading"><span><Sparkles size={17}/> namulS AI 요약</span><div className="ai-summary-heading-actions"><button onClick={copyAiAnswer} aria-label="답변 복사">{summaryCopied?<Check size={15}/>:<Copy size={15}/>}<span>{summaryCopied?"복사됨":"복사"}</span></button><button onClick={()=>setAiSummary(null)} aria-label="요약 닫기"><X size={16}/></button></div></div><div className="ai-summary-text"><MarkdownAnswer content={aiSummary.answer} /></div>{followupMessages.length>0 && <div className="followup-thread">{followupMessages.map((message,index)=><div className={message.role==="user"?"followup-message user-message":"followup-message ai-message"} key={index}><span>{message.role==="user"?"나":"namulS AI"}</span><MarkdownAnswer content={message.content}/></div>)}</div>}<div className="followup-suggestions"><span>추천 질문</span>{["핵심만 세 줄로 정리해 줘","초등학생도 이해하기 쉽게 설명해 줘","장점과 단점을 비교해 줘"].map(question=><button type="button" key={question} onClick={()=>setFollowupInput(question)}>{question}</button>)}</div><form className="followup-form" onSubmit={askFollowup}><input value={followupInput} onChange={e=>setFollowupInput(e.target.value)} placeholder="이 답변에 대해 더 질문해 보세요" maxLength={500}/><button type="submit" disabled={!followupInput.trim()||followupLoading}>{followupLoading?"답변 중...":"질문하기"} <ArrowRight size={14}/></button></form><div className="ai-summary-sources"><strong>참고한 검색 결과</strong>{aiSummary.sources.map(source=><a key={source.number} href={source.url} target="_blank" rel="noreferrer"><span>[{source.number}]</span> {source.title}<ExternalLink size={12}/></a>)}</div><div className="ai-feedback"><span>{summaryFeedback ? "의견을 보내줘서 고마워요!" : "이 AI 답변이 도움이 되었나요?"}</span><button className={summaryFeedback==="up"?"selected":""} onClick={()=>setSummaryFeedback("up")} disabled={!!summaryFeedback} aria-label="도움이 됐어요">👍 도움돼요</button><button className={summaryFeedback==="down"?"selected":""} onClick={()=>setSummaryFeedback("down")} disabled={!!summaryFeedback} aria-label="아쉬워요">👎 아쉬워요</button></div><p className="ai-summary-note">검색 결과의 제목과 설명을 바탕으로 생성한 요약입니다. 원문 전체를 검토한 답변이 아니므로 중요한 정보는 출처에서 확인하세요.</p></section>}
          {loading && <div className="loading-state"><span className="loader" /><p>더 나은 결과를 찾고 있어요.</p></div>}
          {!loading && error && <div className="empty-state"><div className="empty-icon"><Search size={22} /></div><h3>결과를 찾지 못했어요</h3><p>{error}</p></div>}

          {!loading && visibleResults.length > 0 && activeTab === "images" && (
            <div className="image-grid">
              {visibleResults.map(item => <article className="image-card" key={item.id}>
                <a href={item.url} target={openNewTab ? "_blank" : "_self"} rel="noreferrer" className="image-link">
                  <img src={item.image} alt={item.title} loading="lazy" />
                </a>
                <div className="image-card-footer"><span title={item.title}>{item.title}</span><button className={isSaved(item) ? "save-button saved" : "save-button"} onClick={() => toggleSaved(item)} aria-label="즐겨찾기"><Bookmark size={16} fill={isSaved(item) ? "currentColor" : "none"} /></button></div>
              </article>)}
            </div>
          )}

          {!loading && visibleResults.length > 0 && activeTab !== "images" && (
            <div className={compactView ? "result-list compact-results" : "result-list"}>
              {visibleResults.map(item => <article className="result-card" key={item.id}>
                {item.image && <a className="result-thumb" href={item.url} target={openNewTab ? "_blank" : "_self"} rel="noreferrer"><img src={item.image} alt="" loading="lazy" /></a>}
                <div className="result-copy">
                  <div className="result-source">{activeTab==="all"?({web:"웹",news:"뉴스",videos:"동영상",wiki:"백과사전"}[item.kind]||item.source):item.source}<span className="relevance-score">관련도 {item.score}</span></div>
                  <div className="result-quality" title={getResultSignals(item,query).reason}><span>노출 이유: {getResultSignals(item,query).reason}</span>{getResultSignals(item,query).signals.map(signal=><span className="quality-signal" key={signal.label} title={signal.detail}>{signal.label}</span>)}</div>
                  <a className="result-title" href={item.url} target={openNewTab ? "_blank" : "_self"} rel="noreferrer">{item.title}<ExternalLink size={14} /></a>
                  <p>{item.description}</p>
                  <span className="result-url">{item.url}</span>
                  <div className="result-actions"><button className="preview-toggle" onClick={()=>addBrowserTab(item)}><Compass size={13}/> 브라우저에 담기</button><button className="preview-toggle" onClick={()=>setPreviewId(previewId===item.id?"":item.id)}><Eye size={13}/>{previewId===item.id?"미리보기 닫기":"내용 미리보기"}</button>
                  <button className="preview-toggle" onClick={()=>copyResultLink(item)}>{copiedId===String(item.id)?<Check size={13}/>:<Copy size={13} />}{copiedId===String(item.id)?"복사됨":"링크 복사"}</button>
                  <label className="source-select-label"><input type="checkbox" aria-label="출처 비교 대상으로 선택" checked={selectedSourceIds.includes(String(item.url || item.id))} onChange={e=>setSelectedSourceIds(current=>e.target.checked?(current.includes(String(item.url || item.id))?current:(current.length>=8?current:[...current,String(item.url || item.id)])):current.filter(id=>id!==String(item.url || item.id)))}/> 비교 선택</label><button className="preview-toggle source-analysis-button" onClick={()=>analyzeSource(item)} disabled={credibilityLoading===String(item.url||item.id)}><Sparkles size={13}/>{credibilityLoading===String(item.url||item.id)?"분석 중…":credibilityByUrl[String(item.url||item.id)]?"다시 분석":"출처 분석"}</button></div>
                  {credibilityByUrl[String(item.url||item.id)] && <div className="source-analysis-panel"><strong><Sparkles size={13}/> AI 출처 점검</strong><MarkdownAnswer content={credibilityByUrl[String(item.url||item.id)]}/><p className="source-analysis-disclaimer">검색 결과의 제목·설명·도메인만을 바탕으로 한 참고 분석입니다. 실제 운영 주체와 원문, 최신 정보는 직접 확인하세요.</p></div>}
                  {previewId===item.id && <div className="result-preview"><strong>{item.title}</strong><p>{item.description || "제공된 요약이 없습니다. 원문 사이트에서 확인해 주세요."}</p><a href={item.url} target="_blank" rel="noreferrer">원문 열기 <ExternalLink size={12}/></a></div>}
                </div>
                <button className={isSaved(item) ? "save-button saved" : "save-button"} onClick={() => toggleSaved(item)} aria-label="즐겨찾기"><Bookmark size={17} fill={isSaved(item) ? "currentColor" : "none"} /></button>
              </article>)}
            </div>
          )}
          {activeTab === "map" && results.length > 0 && results[0].lat && (
            <div className="map-preview">
              <iframe title="검색 장소 지도" loading="lazy" src={"https://www.openstreetmap.org/export/embed.html?bbox=" + (results[0].lon - 0.08) + "%2C" + (results[0].lat - 0.05) + "%2C" + (results[0].lon + 0.08) + "%2C" + (results[0].lat + 0.05) + "&layer=mapnik&marker=" + results[0].lat + "%2C" + results[0].lon} />
              <a href={results[0].url} target={openNewTab ? "_blank" : "_self"} rel="noreferrer">OpenStreetMap에서 크게 보기</a>
            </div>
          )}
          {activeTab === "web" && !loading && results.length > 0 && (
            <div className="pagination">
              <button disabled={page <= 0 || loading} onClick={() => search(query, "web", Math.max(0, page - 1))}>이전</button>
              <span>{page + 1} 페이지</span>
              <button disabled={!hasMore || loading} onClick={() => search(query, "web", page + 1)}>다음</button>
            </div>
          )}
          <div className="source-note">Ctrl/⌘ + K를 누르면 언제든 검색창으로 이동합니다. · 관련도 점수는 검색어와 제목·설명 간 일치도를 계산한 참고 지표입니다. 원문과 정확성은 제공 사이트에서 확인해 주세요.</div>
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

      {panel === "settings" && <div className="panel-backdrop" onClick={() => setPanel("")}>
        <aside className="side-panel settings-panel" onClick={event => event.stopPropagation()}>
          <div className="panel-head"><div><span className="panel-kicker">PREFERENCES</span><h2>검색 설정</h2></div><button className="icon-button" onClick={() => setPanel("")}><X size={18} /></button></div>
          <div className="setting-row"><div><strong>세이프서치</strong><p>웹 검색에서 성인·부적절한 결과를 줄입니다.</p></div><input type="checkbox" checked={safeSearch} onChange={event => { setSafeSearch(event.target.checked); localStorage.setItem("namuls-safe-search", String(event.target.checked)); }} /></div>
          <div className="setting-row"><div><strong>새 탭에서 열기</strong><p>검색 결과 링크를 새 탭으로 엽니다.</p></div><input type="checkbox" checked={openNewTab} onChange={event => { setOpenNewTab(event.target.checked); localStorage.setItem("namuls-new-tab", String(event.target.checked)); }} /></div>
          <div className="setting-row"><div><strong>검색 기록</strong><p>이 기기에 최근 검색어를 저장합니다.</p></div><button className="text-action" onClick={() => setHistory([])}>기록 삭제</button></div>
          <div className="setting-row"><div><strong>저장한 항목</strong><p>북마크한 검색 결과를 관리합니다.</p></div><button className="text-action" onClick={() => setPanel("saved")}>열기</button></div>
        </aside>
      </div>}
      {panel === "projects" && <div className="panel-backdrop" onClick={() => setPanel("")}>
        <aside className="side-panel projects-panel" onClick={event => event.stopPropagation()}>
          <div className="panel-head"><div><span className="panel-kicker">RESEARCH WORKSPACE</span><h2>리서치 프로젝트</h2></div><button className="icon-button" onClick={() => setPanel("")}><X size={18}/></button></div>
          <div className="project-create-box">
            <strong>{activeProjectId?"현재 프로젝트 편집":"현재 검색 저장"}</strong>
            <input value={projectName} onChange={event=>setProjectName(event.target.value)} placeholder="프로젝트 이름 (예: 인공지능 시장 조사)" maxLength={80}/>
            <textarea value={projectNote} onChange={event=>setProjectNote(event.target.value)} placeholder="조사 메모, 핵심 질문, 다음에 확인할 내용..." rows={4} maxLength={5000}/>
            <button className="project-primary-button" onClick={saveResearchProject} disabled={!query.trim() || !results.length}><Bookmark size={14}/>{activeProjectId?"변경 사항 저장":"현재 검색을 프로젝트로 저장"}</button>
            {activeProjectId && <button className="project-secondary-button" onClick={()=>{setActiveProjectId("");setProjectName("");setProjectNote("");}}>새 프로젝트로 저장하기</button>}
          </div>
          <div className="project-list-heading"><strong>내 프로젝트</strong><span>{projects.length}/30</span></div>
          {projects.length ? <div className="research-project-list">{projects.map(project=><article className={"research-project-item"+(activeProjectId===project.id?" active":"")} key={project.id}>
            <button className="research-project-open" onClick={()=>openResearchProject(project)}><strong>{project.name}</strong><span>검색어 · {project.query}</span><small>{(project.results||[]).length}개 자료 · {new Date(project.updatedAt||project.createdAt).toLocaleDateString("ko-KR")}</small></button>
            <button className="icon-button small project-delete" onClick={()=>deleteResearchProject(project.id)} aria-label="프로젝트 삭제"><Trash2 size={15}/></button>
          </article>)}</div> : <div className="panel-empty"><Layers size={25}/><p>아직 프로젝트가 없습니다.</p><span>검색 결과를 프로젝트로 저장해 조사 내용을 모아 보세요.</span></div>}
          <p className="project-storage-note">프로젝트는 현재 브라우저의 이 기기에 저장됩니다. 브라우저 데이터 삭제 또는 다른 기기에서는 보이지 않을 수 있습니다.</p>
        </aside>
      </div>}
      {panel === "graph" && <div className="panel-backdrop" onClick={()=>setPanel("")}>
        <aside className="side-panel graph-panel" onClick={event=>event.stopPropagation()}>
          <div className="panel-head"><div><span className="panel-kicker">KNOWLEDGE MAP</span><h2>지식 그래프</h2></div><button className="icon-button" onClick={()=>setPanel("")}><X size={18}/></button></div>
          <p className="graph-description">현재 검색 결과의 제목과 설명에서 함께 등장하는 핵심 단어를 연결했습니다. 노드를 누르면 해당 키워드로 다시 검색합니다.</p>
          {graphData.nodes.length ? <div className="knowledge-graph"><svg viewBox="0 0 460 380" role="img" aria-label="검색 결과 핵심 키워드 관계 그래프">
            {graphData.edges.map((edge,index)=>{const a=graphData.nodes.find(n=>n.id===edge.from),b=graphData.nodes.find(n=>n.id===edge.to);return a&&b?<line key={index} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="currentColor" strokeOpacity={Math.min(.5,.12+edge.weight*.08)} strokeWidth={1+edge.weight*.35}/>:null})}
            {graphData.nodes.map(node=><g key={node.id} className="graph-node" onClick={()=>{setPanel("");search(query+" "+node.id,"web");}} role="button" tabIndex="0"><circle cx={node.x} cy={node.y} r={Math.min(27,15+node.count*2)}/><text x={node.x} y={node.y+4}>{node.id.length>9?node.id.slice(0,8)+"…":node.id}</text></g>)}
          </svg></div> : <div className="panel-empty"><Network size={25}/><p>그래프를 만들 검색 결과가 없습니다.</p><span>먼저 검색을 실행해 자료를 모아 주세요.</span></div>}
          <div className="graph-legend"><span>● 핵심 키워드</span><span>선이 진할수록 여러 자료에서 함께 등장합니다.</span></div>
          <button className="project-primary-button graph-ai-button" onClick={analyzeGraph} disabled={!results.length||graphInsightLoading}><Sparkles size={14}/>{graphInsightLoading?"AI가 관계를 분석하는 중…":"AI로 주제 관계 해석하기"}</button>
          {graphInsight && <div className="agent-report graph-insight"><MarkdownAnswer content={graphInsight}/></div>}
        </aside></div>}
      {panel === "browser" && <div className="panel-backdrop" onClick={()=>setPanel("")}>
        <aside className="side-panel browser-panel" onClick={event=>event.stopPropagation()}>
          <div className="panel-head"><div><span className="panel-kicker">PERSONAL WEB SPACE</span><h2>나만의 브라우저</h2></div><button className="icon-button" onClick={()=>setPanel("")}><X size={18}/></button></div>
          <form className="browser-address-form" onSubmit={addBrowserUrl}><Compass size={16}/><input value={browserUrl} onChange={e=>setBrowserUrl(e.target.value)} placeholder="웹 주소 입력 (예: wikipedia.org)"/><button type="submit"><Plus size={15}/> 추가</button></form>
          <div className="browser-section-title"><strong>열어 둔 탭</strong><span>{browserTabs.length}/20</span></div>
          {browserTabs.length ? <div className="browser-tab-list">{browserTabs.map(tab=><article className="browser-tab-item" key={tab.id}><button className="browser-tab-open" onClick={()=>launchBrowserTab(tab)}><span className="browser-favicon">{(tab.title||"W").slice(0,1).toUpperCase()}</span><span><strong>{tab.title}</strong><small>{tab.url}</small></span><ExternalLink size={14}/></button><button className="icon-button small" onClick={()=>setBrowserTabs(current=>current.filter(x=>x.id!==tab.id))} aria-label="탭 닫기"><X size={14}/></button></article>)}</div> : <div className="panel-empty"><Compass size={24}/><p>저장된 탭이 없습니다.</p><span>검색 결과의 '브라우저에 담기'를 눌러 탭을 모아 보세요.</span></div>}
          <div className="browser-section-title browser-history-title"><strong><History size={14}/> 최근 방문</strong><button onClick={()=>setBrowserHistory([])}>기록 지우기</button></div>
          <div className="browser-history-list">{browserHistory.slice(0,12).map((item,index)=><button key={item.url+index} onClick={()=>launchBrowserTab(item)}><span>{item.title}</span><small>{(()=>{try{return new URL(item.url).hostname}catch{return item.url}})()}</small></button>)}</div>
          <p className="project-storage-note">탭과 방문 기록은 이 브라우저에 저장됩니다. 외부 사이트는 보안 정책상 namulS 안에 직접 표시하지 않고 새 탭으로 엽니다.</p>
        </aside></div>}
      {panel === "agent" && <div className="panel-backdrop" onClick={()=>setPanel("")}>
        <aside className="side-panel agent-panel" onClick={event=>event.stopPropagation()}>
          <div className="panel-head"><div><span className="panel-kicker">AUTONOMOUS RESEARCH</span><h2>namulS AI 에이전트</h2></div><button className="icon-button" onClick={()=>setPanel("")}><X size={18}/></button></div>
          <p className="agent-intro">조사 목표를 입력하면 관련 검색어를 확장하고, 자료를 모아 근거 중심 보고서를 작성합니다.</p>
          <form className="agent-form" onSubmit={runAgent}><textarea value={agentGoal} onChange={e=>setAgentGoal(e.target.value)} placeholder="예: 생성형 AI가 교육에 미치는 영향과 장단점을 조사해 줘." rows={4} maxLength={300}/><button className="project-primary-button" type="submit" disabled={!agentGoal.trim()||agentLoading}><Bot size={15}/>{agentLoading?"자료 수집 및 분석 중…":"조사 시작"}</button></form>
          {agentLoading && <div className="agent-progress"><span className="loader"/><p>검색 자료를 확장하고 AI가 분석하고 있어요. 잠시 기다려 주세요.</p></div>}
          {agentReport && <section className="agent-report"><div className="browser-section-title"><strong>조사 보고서</strong><button onClick={exportAgentReport}>보고서 저장</button></div><MarkdownAnswer content={agentReport}/>{agentSources.length>0&&<div className="comparison-sources"><strong>참고 자료</strong>{agentSources.map(x=><a key={x.number} href={x.url} target="_blank" rel="noreferrer"><span>[{x.number}]</span>{x.title}<ExternalLink size={12}/></a>)}</div>}</section>}
          <p className="project-storage-note">AI는 검색 결과 제목과 설명을 바탕으로 조사합니다. 원문 전체를 자동 열람하거나 사실을 독립 검증하는 기능은 아니므로 중요한 내용은 출처에서 확인하세요.</p>
        </aside></div>}
      {panel === "saved" && <div className="panel-backdrop" onClick={() => setPanel("")}>
        <aside className="side-panel" onClick={event => event.stopPropagation()}>
          <div className="panel-head"><div><span className="panel-kicker">YOUR LIBRARY</span><h2>저장한 항목</h2></div><button className="icon-button" onClick={() => setPanel("")}><X size={18} /></button></div>
          {saved.length ? <div className="saved-list">{saved.map(item => <div className="saved-item" key={item.id}><div><a href={item.url} target={openNewTab ? "_blank" : "_self"} rel="noreferrer">{item.title}</a><p>{item.source || "namulS"}</p></div><button className="icon-button small" onClick={() => toggleSaved(item)} aria-label="삭제"><Trash2 size={16} /></button></div>)}</div> : <div className="panel-empty"><Bookmark size={24} /><p>아직 저장한 항목이 없습니다.</p><span>검색 결과에서 북마크를 눌러 보관할 수 있어요.</span></div>}
        </aside>
      </div>}

      {panel === "menu" && <div className="mobile-popover"><button onClick={() => setPanel("graph")}><Network size={17}/>지식 그래프</button><button onClick={() => setPanel("browser")}><Compass size={17}/>나만의 브라우저</button><button onClick={() => setPanel("agent")}><Bot size={17}/>AI 에이전트</button><button onClick={() => setPanel("projects")}><Layers size={17} />리서치 프로젝트</button><button onClick={() => setPanel("saved")}><Bookmark size={17} />저장한 항목</button><button onClick={() => setPanel("settings")}><Settings size={17} />검색 설정</button><button onClick={() => setTheme(theme === "light" ? "dark" : "light")}>{theme === "light" ? <Moon size={17} /> : <Sun size={17} />}테마 변경</button></div>}

      <footer className="footer"><div className="footer-brand"><img src={brandMark} alt="" />namulS</div><span>Search beyond.</span><span className="footer-copy">© 2026 namulS. Made for discovery.</span></footer>
    </main>
  );
}

createRoot(document.getElementById("root")).render(<App />);