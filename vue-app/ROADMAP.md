# Blueberry Vue App — Roadmap & Checklist

Development is organized by feature categories.

---

## Foundation & Architecture

- [x] Scaffold Vue 3 + TS + Vite project
- [x] Install core libraries (Tailwind, PrimeVue, Pinia, Vue Router, Better-Auth, Axios, Dexie)
- [x] Set up folder structure (`src/components`, `src/views`, `src/stores`, `src/services`, etc.)
- [x] Configure Tailwind CSS v4
- [x] Set up base routing shell
- [x] Set up Pinia store structure
- [x] Integrate shared types workspace (`../shared`)
- [x] Configure ESLint and Prettier for code quality
- [x] Progressive Web App (PWA) support (offline support and installability)
- [ ] SEO Optimization (Server-Side Rendering / Static Site Generation)
- [x] Comprehensive Unit Testing suites (Vitest for frontend, Jest for backend)
- [x] Automated CI/CD Pipeline & Pre-Push Quality Gate (GitHub Actions workflow, local CI runner, and GHCR container publishing)
- [ ] Performance Optimization
  - [x] Route-level and component lazy loading (dynamic chunking, isolated drawer loading)
  - [x] Database query optimization (indexes, column projection, watchlist TTL cache)
  - [x] Native image lazy loading, async decoding & skeleton shimmer (`AppImage`)
  - [x] HTTP Cache-Control headers on static list endpoints
  - [ ] Responsive image sizing presets & edge optimization proxy (WebP/AVIF)
  - [ ] Large list DOM virtualization (Search, Watchlists, Collections)
  - [ ] Client-side API response deduplication / SWR caching
- [x] Multi-Engine Database Abstraction (Support for SQLite, LibSQL/Turso, PostgreSQL via Neon/Supabase — Completed in Backend)
- [ ] Model Context Protocol (MCP) Server Integration (Standard tool server for AI orchestrators, Tulip, Claude Desktop, and agent clients)

## Authentication & User Accounts

- [x] User Registration and Login via Better-Aut
- [x] Password Recovery and Reset flows
- [x] User Profile management and Settings
- [x] State management for user sessions
- [ ] Social Logins (Google, GitHub, Apple)
- [ ] Two-Factor Authentication (2FA)
- [x] Role-Based Access Control (Admin dashboards for moderating custom content/users)
- [x] OAuth 2.0 Consent & Connected Apps UI (`/oauth/consent`, `/settings/connected-apps`, safe post-login redirect validation)

## Media Discovery & Browsing

- [x] Browsing libraries for Movies, TV Shows, and People
- [x] Filtering content by Genres and Languages
- [x] Detailed pages for Movies and TV Shows (synopsis, cast, metadata)
- [x] Responsive side menu and navigation bar
- [x] Advanced Search (Global search across movies, shows, and people with Dexie-powered recent history)
- [ ] Personalized Recommendations (Based on user watchlists and history)
- [x] Trending/Popular Feeds (Dedicated sections for currently trending content)
- [x] Embedded video players for trailers and teasers (`TrailerModal` with YouTube embeds and fallback)

## User Interactions & Custom Content

- [x] Watchlists (Add/remove media to personal watchlist)
- [x] Custom Movies & People (Forms to add user-generated content)
- [x] Cast Editor (Dedicated UI to manage cast and crew for custom movies)
- [ ] Ratings & Reviews (Allow users to rate and write reviews for movies/shows)
- [x] Custom Collections (Create, share, and follow user-generated lists like "Best Sci-Fi of 2020")
- [ ] Comments & Discussions (Community features for specific media or episodes)

## UI, UX & Design

- [x] Clean, modern aesthetic using Tailwind CSS
- [x] Rich component library integration (PrimeVue)
- [x] Responsive layouts with interactive components (Media Drawers, Hero Carousels)
- [x] Theme Toggle (Full Dark Mode / Light Mode support with user preference saving)
- [ ] Internationalization (i18n) support
- [ ] Infinite Scrolling (Seamlessly load more content on list pages)
- [x] Micro-animations (Enhanced transition effects for page navigations and interactions)
