# MapleDesk TSX — R Shiny App for Posit Connect / RStudio Connect

Ready-to-deploy Canadian market (TSX/TSXV) day trading signal application.

## Included Files
- `app.R` — Responsive `bslib` Shiny interface, interactive `plotly` candlestick chart with VWAP/EMA/Stop/Target lines, `DT` screener table, and auto-refresh timer.
- `R/data_feed.R` — Yahoo Finance v8 chart JSON API loader for `.TO` tickers with graceful fallback.
- `R/indicators.R` — `TTR` and `zoo` calculations for VWAP (±1σ bands), EMA 9/21/50, RSI(14), MACD(12,26,9), ATR(14), RVOL, and 30-min Opening Range Breakout.
- `R/strategy.R` — Multi-factor scoring (-100 to +100), TSX session timing guide, ATR stop/target calculation, and CAD position sizing.
- `deploy.R` — Generates `manifest.json` and deploys directly to Posit Connect / RStudio Connect.
- `manifest.json` — Ready for Git-backed Connect deployment.
- `.rscignore` — Excludes local dev/secret files from deployment bundle.
- `Dockerfile` — Optional containerized deployment.

## Current Strategy Configuration Embedded
- Account Capital: $50,000 CAD
- Max Risk / Trade: 1%
- Watchlist (20 tickers): RY.TO, TD.TO, BNS.TO, BMO.TO, CM.TO, SHOP.TO, CSU.TO, CNQ.TO, SU.TO, ENB.TO, TRP.TO, CP.TO, CNR.TO, ATD.TO, DOL.TO, BCE.TO, T.TO, AEM.TO, ABX.TO, XIU.TO
- Hard Flatten Time: 15:45 ET

## Option 1: Direct Push via `rsconnect`
```r
# In ~/.Renviron:
# CONNECT_SERVER=https://connect.your-org.ca
# CONNECT_API_KEY=your_posit_connect_api_key

source("deploy.R")
```

## Option 2: Git-Backed Deployment on Posit Connect
1. Push this folder to GitHub/GitLab/Bitbucket.
2. In Posit Connect, click **Publish → Import from Git**.
3. Select the repository, branch, and subdirectory containing `manifest.json`.
4. Connect automatically installs the exact CRAN packages and hosts the app.

## Disclaimer
Signals are quantitative technical screeners for educational and research purposes only—not investment advice. Always verify live quotes with your Canadian brokerage before placing orders.
