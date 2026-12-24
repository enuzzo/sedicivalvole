import { useState } from "react";
import { DialogSurface } from "../app/dialog-surface.jsx";
import { APP_BUILD, APP_VERSION } from "../app/build-info.js";
import { NEWS_CHAPTERS, SPLASH_ITEMS } from "./news-model.js";
import "./news.css";

/** The key above the start panel: always there, lit until this release has been read. */
export function NewsButton({ fresh, onOpen }) {
  return <button type="button" className="intro-news" data-fresh={fresh || undefined} aria-haspopup="dialog" onClick={onOpen}>
    <span className="intro-news-art" aria-hidden="true">
      {SPLASH_ITEMS.slice(0, 3).map((item) => <img key={item.id} src={item.image} alt="" width="40" height="40" decoding="async" />)}
    </span>
    <span className="intro-news-words"><strong>What's new</strong><small>and how it works</small></span>
  </button>;
}

/** Opens once per release, before the start panel. One touch leaves it. */
export function NewsSplash({ onTry, onMore, onClose }) {
  return <DialogSurface className="news-dialog" labelledBy="news-splash-title" onClose={onClose} panelClass="news-splash" backdropClass="news-backdrop" dismissDirection="down">
    <header><h2 id="news-splash-title">New in sedicivalvole</h2><small>Version {APP_VERSION}, <span>build {APP_BUILD}</span></small></header>
    <div className="news-posters">
      {SPLASH_ITEMS.map((item) => <button type="button" key={item.id} className="news-poster" onClick={() => onTry(item)}>
        <img src={item.image} alt="" width="160" height="160" decoding="async" />
        <strong>{item.title}</strong>
        <small>{item.short}</small>
        <span className="news-try">{item.action}</span>
      </button>)}
    </div>
    <footer>
      <button type="button" onClick={onMore}>See everything</button>
      <button type="button" className="news-continue" data-dialog-initial-focus onClick={onClose}>Continue</button>
    </footer>
  </DialogSurface>;
}

/** Changelog and tutorial in one place: a list on the left, the chosen thing on the right. */
export function NewsPage({ onTry, onClose }) {
  const [chapterId, setChapterId] = useState(NEWS_CHAPTERS[0].id);
  const chapterIndex = Math.max(0, NEWS_CHAPTERS.findIndex((entry) => entry.id === chapterId));
  const chapter = NEWS_CHAPTERS[chapterIndex];
  const [chosen, setChosen] = useState({});
  const item = chapter.items.find((entry) => entry.id === chosen[chapter.id]) ?? chapter.items[0];
  const List = chapter.ordered ? "ol" : "ul";
  return <DialogSurface className="news-dialog" labelledBy="news-page-title" onClose={onClose} panelClass="news-page" backdropClass="news-backdrop" dismissDirection="down">
    <header>
      <div><h2 id="news-page-title">What's new</h2><small>Version {APP_VERSION}, <span>build {APP_BUILD}</span></small></div>
      <nav className="ni-switch" aria-label="Chapters" data-index={chapterIndex} style={{ "--switch-count": NEWS_CHAPTERS.length }}>
        <span className="ni-switch-thumb" aria-hidden="true" />
        {NEWS_CHAPTERS.map((entry) => <button type="button" key={entry.id} aria-pressed={entry.id === chapter.id} onClick={() => setChapterId(entry.id)}>{entry.label}</button>)}
      </nav>
      <button type="button" data-dialog-initial-focus onClick={onClose}>Close</button>
    </header>
    <List className="news-list">
      {chapter.items.map((entry, index) => <li key={entry.id}>
        <button type="button" aria-pressed={entry.id === item.id} onClick={() => setChosen((current) => ({ ...current, [chapter.id]: entry.id }))}>
          <img src={entry.image} alt="" width="52" height="52" decoding="async" />
          <span><strong>{chapter.ordered ? `${index + 1}. ` : ""}{entry.title}</strong>{entry.date ? <small>{entry.date}</small> : null}</span>
        </button>
      </li>)}
    </List>
    <article className="news-stage" aria-live="polite">
      <img key={item.image} src={item.image} data-whole={item.whole || undefined} alt="" decoding="async" />
      <div>
        <div><h3>{item.title}</h3>{chapter.ordered ? null : <small>Since <span>build {item.build ?? APP_BUILD}</span></small>}</div>
        <button type="button" className="news-start" aria-label={`Try it now: ${item.title}`} onClick={() => onTry(item)}>Try it now</button>
        <p>{item.text}</p>
      </div>
    </article>
  </DialogSurface>;
}
