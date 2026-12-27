# namulS

**Search beyond.** A lightweight search experience built with React and Vite.

## Stack
- React + Vite
- Lucide React icons
- CSS with a Liquid Glass-inspired interface
- Local browser storage for recent searches and saved results

## Public data sources
- Wikipedia search API for web-style and encyclopedia results
- Wikimedia Commons API for image results
- GDELT DOC API for news results

No API key or payment card is required for the current implementation. Public APIs have their own availability, rate limits, and usage policies.

## Run locally
```bash
npm install
npm run dev
```

## Build
```bash
npm run build
npm run preview
```

## Deploy
Connect this repository to Cloudflare Pages:
- Framework preset: Vite
- Build command: `npm run build`
- Build output directory: `dist`

The interface is a first MVP. The web tab currently uses Wikipedia's public search API as a key-free starting source; it is not a full-web crawler or a Google-scale index.