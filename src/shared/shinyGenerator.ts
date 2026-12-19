import type { StrategyConfig } from './types';

export interface ShinyBundleFile {
  path: string;
  language: 'r' | 'json' | 'dockerfile' | 'markdown' | 'text';
  description: string;
  content: string;
}

export function generateShinyBundleFiles(config: StrategyConfig): ShinyBundleFile[] {
  const tickerVector = config.tickers.map((t) => `"${t}"`).join(',\n  ');

  const dataFeedR = `# R/data_feed.R
# Live Canadian TSX / TSXV market data loader for MapleDesk Shiny
# Uses Yahoo Finance v8 chart JSON API via httr2 with graceful fallback

suppressPackageStartupMessages({
  library(httr2)
  library(jsonlite)
  library(dplyr)
  library(lubridate)
})

TSX_UNIVERSE <- tibble::tribble(
  ~symbol,  ~name,                           ~sector,       ~base_price,
  "RY.TO",  "Royal Bank of Canada",          "Financials",  176.40,
  "TD.TO",  "Toronto-Dominion Bank",         "Financials",   82.15,
  "BNS.TO", "Bank of Nova Scotia",           "Financials",   74.60,
  "BMO.TO", "Bank of Montreal",              "Financials",  138.90,
  "CM.TO",  "CIBC",                          "Financials",   89.25,
  "SHOP.TO","Shopify Inc.",                  "Technology",  152.80,
  "CSU.TO", "Constellation Software",        "Technology", 4480.00,
  "CNQ.TO", "Canadian Natural Resources",    "Energy",       46.85,
  "SU.TO",  "Suncor Energy Inc.",            "Energy",       53.40,
  "ENB.TO", "Enbridge Inc.",                 "Energy",       60.15,
  "TRP.TO", "TC Energy Corp.",               "Energy",       67.30,
  "CP.TO",  "Canadian Pacific Kansas City",  "Industrials", 109.75,
  "CNR.TO", "Canadian National Railway",     "Industrials", 149.20,
  "ATD.TO", "Alimentation Couche-Tard",      "Consumer",     77.90,
  "DOL.TO", "Dollarama Inc.",                "Consumer",    144.60,
  "BCE.TO", "BCE Inc.",                      "Telecom",      34.80,
  "T.TO",   "TELUS Corporation",             "Telecom",      21.45,
  "AEM.TO", "Agnico Eagle Mines",            "Materials",   118.50,
  "ABX.TO", "Barrick Gold Corp.",            "Materials",    24.90,
  "XIU.TO", "iShares S&P/TSX 60 ETF",        "ETF",          39.20
)

fetch_yahoo_bars <- function(symbol, interval = "5m") {
  range_param <- switch(interval,
    "5m"  = "5d",
    "15m" = "10d",
    "1d"  = "6mo",
    "5d"
  )

  url <- sprintf(
    "https://query1.finance.yahoo.com/v8/finance/chart/%s?interval=%s&range=%s&includePrePost=false",
    utils::URLencode(symbol, reserved = TRUE),
    interval,
    range_param
  )

  tryCatch({
    resp <- request(url) |>
      req_headers("User-Agent" = "Mozilla/5.0 (PositConnect; MapleDesk-TSX)") |>
      req_timeout(8) |>
      req_perform()

    payload <- resp_body_json(resp, simplifyVector = TRUE)
    result <- payload$chart$result
    if (is.null(result) || length(result) == 0) return(NULL)

    ts <- result$timestamp[[1]]
    quote <- result$indicators$quote[[1]]
    if (is.null(ts) || is.null(quote$close)) return(NULL)

    dt <- as.POSIXct(ts, origin = "1970-01-01", tz = "America/Toronto")
    df <- tibble::tibble(
      timestamp    = dt,
      session_date = format(dt, "%Y-%m-%d"),
      label        = if (interval == "1d") format(dt, "%b %d") else format(dt, "%b %d %H:%M"),
      open         = as.numeric(quote$open[[1]]),
      high         = as.numeric(quote$high[[1]]),
      low          = as.numeric(quote$low[[1]]),
      close        = as.numeric(quote$close[[1]]),
      volume       = as.numeric(quote$volume[[1]])
    ) |>
      dplyr::filter(!is.na(open), !is.na(high), !is.na(low), !is.na(close)) |>
      dplyr::mutate(volume = ifelse(is.na(volume) | volume <= 0, 1000, volume))

    if (nrow(df) < 30) return(NULL)
    attr(df, "source") <- "live"
    df
  }, error = function(e) {
    NULL
  })
}

# Deterministic synthetic fallback if egress to Yahoo Finance is restricted
generate_fallback_bars <- function(symbol, base_price = 50, interval = "5m") {
  seed <- sum(utf8ToInt(symbol))
  set.seed(seed)
  n <- if (interval == "1d") 90 else 120
  step_sec <- switch(interval, "5m" = 300, "15m" = 900, "1d" = 86400, 300)
  end_time <- Sys.time()
  ts <- seq(from = end_time - n * step_sec, to = end_time, length.out = n)
  dt <- as.POSIXct(ts, tz = "America/Toronto")

  drift <- ((seed %% 7) - 3) * 0.00025
  vol <- 0.0035
  rets <- rnorm(n, mean = drift, sd = vol)
  closes <- base_price * cumprod(1 + rets)
  opens <- dplyr::lag(closes, default = base_price)
  spreads <- abs(rnorm(n, mean = vol * 0.65, sd = vol * 0.25)) * closes
  highs <- pmax(opens, closes) + spreads
  lows <- pmin(opens, closes) - spreads
  vols <- round(runif(n, 35000, 220000))

  df <- tibble::tibble(
    timestamp    = dt,
    session_date = format(dt, "%Y-%m-%d"),
    label        = if (interval == "1d") format(dt, "%b %d") else format(dt, "%b %d %H:%M"),
    open         = round(opens, 2),
    high         = round(highs, 2),
    low          = round(lows, 2),
    close        = round(closes, 2),
    volume       = vols
  )
  attr(df, "source") <- "fallback"
  df
}

get_tsx_bars <- function(symbol, interval = "5m") {
  live <- fetch_yahoo_bars(symbol, interval = interval)
  if (!is.null(live)) return(live)
  meta <- TSX_UNIVERSE |> dplyr::filter(symbol == !!symbol)
  bp <- if (nrow(meta) > 0) meta$base_price[1] else 40.0
  generate_fallback_bars(symbol, base_price = bp, interval = interval)
}
`;

  const indicatorsR = `# R/indicators.R
# Technical indicator pipeline matching MapleDesk TSX strategy engine

suppressPackageStartupMessages({
  library(TTR)
  library(dplyr)
  library(zoo)
})

add_technical_indicators <- function(df, interval = "5m", cfg) {
  n <- nrow(df)
  tp <- (df$high + df$low + df$close) / 3

  # Session VWAP + 1-sigma bands (resets daily for intraday bars)
  if (interval != "1d") {
    df <- df |>
      dplyr::group_by(session_date) |>
      dplyr::mutate(
        .tp        = (high + low + close) / 3,
        .cum_pv    = cumsum(.tp * volume),
        .cum_v     = cumsum(volume),
        .cum_p2v   = cumsum((.tp^2) * volume),
        vwap       = .cum_pv / pmax(.cum_v, 1),
        .var       = pmax(0, .cum_p2v / pmax(.cum_v, 1) - vwap^2),
        vwap_upper = vwap + sqrt(.var),
        vwap_lower = vwap - sqrt(.var),
        .bar_in_day = dplyr::row_number()
      ) |>
      dplyr::ungroup()

    orb_bars <- max(1L, round(cfg$orb_minutes / ifelse(interval == "5m", 5, 15)))
    orb_tbl <- df |>
      dplyr::filter(.bar_in_day <= orb_bars) |>
      dplyr::group_by(session_date) |>
      dplyr::summarise(
        orb_high = max(high, na.rm = TRUE),
        orb_low  = min(low, na.rm = TRUE),
        .groups  = "drop"
      )
    df <- df |>
      dplyr::left_join(orb_tbl, by = "session_date") |>
      dplyr::mutate(
        orb_high = ifelse(.bar_in_day >= orb_bars, orb_high, NA_real_),
        orb_low  = ifelse(.bar_in_day >= orb_bars, orb_low, NA_real_)
      ) |>
      dplyr::select(-dplyr::starts_with("."))
  } else {
    df <- df |>
      dplyr::mutate(
        .tp = tp,
        vwap = zoo::rollapplyr(.tp * volume, 20, sum, partial = TRUE) /
               pmax(zoo::rollapplyr(volume, 20, sum, partial = TRUE), 1),
        vwap_upper = vwap * 1.015,
        vwap_lower = vwap * 0.985,
        orb_high = dplyr::lag(zoo::rollmaxr(high, 5, fill = NA), 1),
        orb_low  = dplyr::lag(zoo::rollapplyr(low, 5, min, fill = NA), 1)
      ) |>
      dplyr::select(-.tp)
  }

  # EMA stack
  df$ema_fast  <- if (n >= cfg$ema_fast)  TTR::EMA(df$close, n = cfg$ema_fast)  else rep(NA_real_, n)
  df$ema_slow  <- if (n >= cfg$ema_slow)  TTR::EMA(df$close, n = cfg$ema_slow)  else rep(NA_real_, n)
  df$ema_trend <- if (n >= cfg$ema_trend) TTR::EMA(df$close, n = cfg$ema_trend) else rep(NA_real_, n)

  # RSI (Wilder)
  df$rsi <- if (n > cfg$rsi_period) TTR::RSI(df$close, n = cfg$rsi_period) else rep(NA_real_, n)

  # MACD (12, 26, 9)
  if (n >= 35) {
    macd_mat <- TTR::MACD(df$close, nFast = 12, nSlow = 26, nSig = 9, maType = "EMA")
    df$macd        <- macd_mat[, "macd"]
    df$macd_signal <- macd_mat[, "signal"]
    df$macd_hist   <- df$macd - df$macd_signal
  } else {
    df$macd <- NA_real_; df$macd_signal <- NA_real_; df$macd_hist <- NA_real_
  }

  # ATR (14)
  if (n > cfg$atr_period) {
    hlc <- as.matrix(df[, c("high", "low", "close")])
    df$atr <- TTR::ATR(hlc, n = cfg$atr_period)[, "atr"]
  } else {
    df$atr <- df$close * 0.008
  }

  # Relative Volume (20-bar rolling baseline)
  avg_vol <- dplyr::lag(zoo::rollmeanr(df$volume, k = 20, fill = NA), 1)
  avg_vol <- ifelse(is.na(avg_vol) | avg_vol <= 0, mean(df$volume, na.rm = TRUE), avg_vol)
  df$rvol <- df$volume / pmax(avg_vol, 1)

  df
}
`;

  const strategyR = `# R/strategy.R
# Composite multi-factor scoring, exact entry/exit/timing plan & backtest engine

suppressPackageStartupMessages({
  library(dplyr)
  library(tibble)
})

DEFAULT_CONFIG <- list(
  capital_cad          = ${config.capitalCad},
  risk_per_trade_pct   = ${config.riskPerTradePct},
  ema_fast             = ${config.emaFast},
  ema_slow             = ${config.emaSlow},
  ema_trend            = ${config.emaTrend},
  rsi_period           = ${config.rsiPeriod},
  rsi_oversold         = ${config.rsiOversold},
  rsi_overbought       = ${config.rsiOverbought},
  atr_period           = ${config.atrPeriod},
  atr_stop_mult        = ${config.atrStopMult},
  tp1_r_mult           = ${config.tp1RMult},
  tp2_r_mult           = ${config.tp2RMult},
  min_rvol             = ${config.minRvol},
  buy_threshold        = ${config.buyThreshold},
  strong_buy_threshold = ${config.strongBuyThreshold},
  sell_threshold       = ${config.sellThreshold},
  strong_sell_threshold= ${config.strongSellThreshold},
  orb_minutes          = ${config.orbMinutes},
  hard_flatten_time    = "${config.hardFlattenTime}",
  refresh_seconds      = ${config.refreshSeconds},
  allow_short          = ${config.allowShort ? 'TRUE' : 'FALSE'}
)

classify_signal <- function(score, cfg) {
  if (score >= cfg$strong_buy_threshold)  return("Strong Buy")
  if (score >= cfg$buy_threshold)         return("Buy")
  if (score <= cfg$strong_sell_threshold) return("Strong Sell")
  if (score <= cfg$sell_threshold)        return("Sell")
  "Hold"
}

score_snapshot <- function(row, prev_macd_hist, cfg) {
  score <- 0

  # 1. VWAP Bias (+/- 25)
  if (!is.na(row$vwap) && row$vwap > 0) {
    pct <- ((row$close - row$vwap) / row$vwap) * 100
    if (pct > 0.15) score <- score + ifelse(pct > 0.6, 25, 18)
    else if (pct < -0.15) score <- score - ifelse(pct < -0.6, 25, 18)
  }

  # 2. EMA Trend Stack (+/- 20)
  if (!is.na(row$ema_fast) && !is.na(row$ema_slow)) {
    above_trend <- is.na(row$ema_trend) || row$close > row$ema_trend
    below_trend <- is.na(row$ema_trend) || row$close < row$ema_trend
    if (row$ema_fast > row$ema_slow) score <- score + ifelse(above_trend, 20, 10)
    else if (row$ema_fast < row$ema_slow) score <- score - ifelse(below_trend, 20, 10)
  }

  # 3. RSI Momentum (+/- 15)
  if (!is.na(row$rsi)) {
    if (row$rsi <= cfg$rsi_oversold) score <- score + 15
    else if (row$rsi >= 52 && row$rsi < cfg$rsi_overbought) score <- score + 10
    else if (row$rsi >= cfg$rsi_overbought) score <- score - 15
    else if (row$rsi <= 48 && row$rsi > cfg$rsi_oversold) score <- score - 10
  }

  # 4. MACD Impulse (+/- 15)
  if (!is.na(row$macd_hist)) {
    rising  <- !is.na(prev_macd_hist) && row$macd_hist > prev_macd_hist
    falling <- !is.na(prev_macd_hist) && row$macd_hist < prev_macd_hist
    if (row$macd_hist > 0 && rising) score <- score + 15
    else if (row$macd_hist > 0) score <- score + 7
    else if (row$macd_hist < 0 && falling) score <- score - 15
    else if (row$macd_hist < 0) score <- score - 7
  }

  # 5. Opening Range Breakout (+/- 15)
  if (!is.na(row$orb_high) && !is.na(row$orb_low)) {
    if (row$close > row$orb_high) score <- score + 15
    else if (row$close < row$orb_low) score <- score - 15
  }

  # 6. Relative Volume Confirmation (+/- 10)
  if (!is.na(row$rvol) && row$rvol >= cfg$min_rvol) {
    if (score > 0) score <- score + 10
    else if (score < 0) score <- score - 10
  }

  as.integer(max(-100, min(100, round(score))))
}

evaluate_ticker <- function(symbol, df, interval, cfg) {
  source_flag <- attr(df, "source")
  if (is.null(source_flag)) source_flag <- "fallback"

  df <- add_technical_indicators(df, interval = interval, cfg = cfg)
  n <- nrow(df)
  last <- df[n, ]
  prev_macd <- if (n > 1) df$macd_hist[n - 1] else NA_real_

  score <- score_snapshot(last, prev_macd, cfg)
  signal <- classify_signal(score, cfg)

  atr_val <- ifelse(is.na(last$atr) || last$atr <= 0, last$close * 0.008, last$atr)
  risk_per_share <- max(atr_val * cfg$atr_stop_mult, last$close * 0.0025)
  max_risk_cad <- cfg$capital_cad * (cfg$risk_per_trade_pct / 100)
  shares <- min(
    floor(max_risk_cad / risk_per_share),
    floor((cfg$capital_cad * 0.35) / last$close)
  )

  is_buy  <- signal %in% c("Strong Buy", "Buy")
  is_sell <- signal %in% c("Strong Sell", "Sell")

  stop_loss <- if (is_sell) round(last$close + risk_per_share, 2) else round(last$close - risk_per_share, 2)
  target_1  <- if (is_sell) round(max(0.01, last$close - risk_per_share * cfg$tp1_r_mult), 2) else round(last$close + risk_per_share * cfg$tp1_r_mult, 2)
  target_2  <- if (is_sell) round(max(0.01, last$close - risk_per_share * cfg$tp2_r_mult), 2) else round(last$close + risk_per_share * cfg$tp2_r_mult, 2)

  action <- if (is_buy) "Buy Long" else if (is_sell && cfg$allow_short) "Sell Short" else "Stand Aside"
  timing <- if (interval == "1d") "09:45-10:15 ET open confirm" else "09:45-11:15 ET | 13:30-15:15 ET"

  prev_session_close <- {
    if (interval == "1d" && n > 1) df$close[n - 1]
    else {
      prior <- df |> dplyr::filter(session_date != last$session_date)
      if (nrow(prior) > 0) tail(prior$close, 1) else df$open[1]
    }
  }
  day_chg_pct <- round(((last$close - prev_session_close) / prev_session_close) * 100, 2)

  list(
    summary = tibble::tibble(
      Symbol      = symbol,
      Price       = round(last$close, 2),
      ChangePct   = day_chg_pct,
      Signal      = signal,
      Score       = score,
      Action      = action,
      Entry       = round(last$close, 2),
      StopLoss    = stop_loss,
      Target1     = target_1,
      Target2     = target_2,
      Shares      = ifelse(action == "Stand Aside", 0L, as.integer(max(0, shares))),
      RiskCAD     = ifelse(action == "Stand Aside", 0, round(shares * risk_per_share, 2)),
      RVOL        = round(ifelse(is.na(last$rvol), 1, last$rvol), 2),
      RSI         = round(ifelse(is.na(last$rsi), 50, last$rsi), 1),
      VWAP        = round(ifelse(is.na(last$vwap), last$close, last$vwap), 2),
      When        = timing,
      Source      = source_flag
    ),
    bars = df
  )
}

get_tsx_phase <- function(tz = "America/Toronto") {
  now <- as.POSIXlt(Sys.time(), tz = tz)
  mins <- now$hour * 60 + now$min
  wday <- now$wday
  if (wday %in% c(0, 6)) return("Closed (Weekend)")
  if (mins < 570) return("Pre-Market (Wait for 09:30 ET)")
  if (mins < 585) return("Opening Volatility (Avoid 09:30-09:45 ET)")
  if (mins < 690) return("Prime Momentum / ORB Window")
  if (mins < 810) return("Midday Chop (Reduce Size)")
  if (mins < 945) return("Power Hour Trend Window")
  if (mins < 960) return("Closing Auction (Flatten Positions)")
  "After Hours / Closed"
}
`;

  const appR = `# app.R
# MapleDesk TSX — Canadian Day Trading Signal Shiny App
# Ready to deploy to Posit Connect / RStudio Connect

suppressPackageStartupMessages({
  library(shiny)
  library(bslib)
  library(dplyr)
  library(DT)
  library(plotly)
  library(scales)
})

source("R/data_feed.R")
source("R/indicators.R")
source("R/strategy.R")

DEFAULT_TICKERS <- c(
  ${tickerVector}
)

app_theme <- bs_theme(
  version = 5,
  bootswatch = "darkly",
  bg = "#0B1016",
  fg = "#E2E8F0",
  primary = "#10B981",
  secondary = "#334155",
  base_font = font_google("Public Sans"),
  heading_font = font_google("Plus Jakarta Sans"),
  code_font = font_google("IBM Plex Mono")
)

ui <- page_navbar(
  title = "MapleDesk TSX",
  theme = app_theme,
  fillable = FALSE,
  sidebar = sidebar(
    width = 300,
    title = "Strategy Controls",
    selectInput(
      "interval", "Bar Interval",
      choices = c("5 Minute (Intraday)" = "5m", "15 Minute (Swing Intraday)" = "15m", "Daily (Context)" = "1d"),
      selected = "5m"
    ),
    selectizeInput(
      "tickers", "TSX Watchlist (.TO)",
      choices = sort(unique(c(TSX_UNIVERSE$symbol, DEFAULT_TICKERS))),
      selected = DEFAULT_TICKERS,
      multiple = TRUE
    ),
    numericInput("capital_cad", "Account Capital (CAD)", value = DEFAULT_CONFIG$capital_cad, min = 1000, step = 5000),
    sliderInput("risk_pct", "Max Risk per Trade (%)", min = 0.25, max = 3.0, value = DEFAULT_CONFIG$risk_per_trade_pct, step = 0.25),
    sliderInput("atr_stop", "ATR Stop Multiplier", min = 0.75, max = 3.0, value = DEFAULT_CONFIG$atr_stop_mult, step = 0.25),
    sliderInput("tp1_r", "Target 1 (R-Multiple)", min = 1.0, max = 3.5, value = DEFAULT_CONFIG$tp1_r_mult, step = 0.25),
    sliderInput("min_rvol", "Min Relative Volume (x)", min = 0.8, max = 2.5, value = DEFAULT_CONFIG$min_rvol, step = 0.1),
    checkboxInput("allow_short", "Allow Short Signals", value = DEFAULT_CONFIG$allow_short),
    actionButton("refresh_btn", "Refresh TSX Signals", class = "btn-success w-100 mt-2"),
    hr(),
    helpText("Auto-refreshes every ", DEFAULT_CONFIG$refresh_seconds, "s when active."),
    textOutput("session_clock")
  ),

  nav_panel(
    "Signals",
    layout_columns(
      col_widths = c(3, 3, 3, 3),
      value_box("TSX Session Phase", textOutput("phase_box"), showcase = icon("clock")),
      value_box("Buy Signals", textOutput("buy_count_box"), theme = "success"),
      value_box("Sell Signals", textOutput("sell_count_box"), theme = "danger"),
      value_box("Data Feed", textOutput("feed_status_box"), theme = "secondary")
    ),
    card(
      card_header("Live TSX Signal Screener (Click a row to inspect chart & plan)"),
      DTOutput("signals_table")
    ),
    layout_columns(
      col_widths = c(8, 4),
      card(
        card_header(
          class = "d-flex flex-wrap align-items-center justify-content-between gap-2",
          span(textOutput("chart_title", inline = TRUE)),
          div(
            style = "min-width: 240px;",
            selectInput("chart_symbol", label = NULL, choices = NULL, width = "100%")
          )
        ),
        plotlyOutput("candle_plot", height = "460px")
      ),
      card(
        card_header("Execution Plan & Timing"),
        uiOutput("trade_plan_card")
      )
    )
  ),

  nav_panel(
    "Full Strategy",
    layout_columns(
      col_widths = c(6, 6),
      card(
        card_header("01. TSX Intraday Timing Windows (Eastern Time)"),
        tags$ul(
          tags$li(tags$strong("09:30–09:45 ET (Avoid): "), "Opening spread expansion and institutional auction noise. Do not enter."),
          tags$li(tags$strong("09:45–11:30 ET (Prime Window): "), "Cleanest Opening Range Breakouts (ORB) & VWAP continuations."),
          tags$li(tags$strong("11:30–13:30 ET (Midday Caution): "), "Lower volume mean reversion. Reduce size or stand aside."),
          tags$li(tags$strong("13:30–15:45 ET (Power Hour): "), "Afternoon trend continuation aligned with VWAP."),
          tags$li(tags$strong(DEFAULT_CONFIG$hard_flatten_time, " ET (Hard Flatten): "), "Close all intraday positions. Zero overnight gap risk.")
        )
      ),
      card(
        card_header("02. Multi-Factor Scoring Rules (-100 to +100)"),
        tags$ul(
          tags$li(tags$strong("VWAP Alignment (±25 pts): "), "Price above/below session VWAP."),
          tags$li(tags$strong("EMA Trend Stack (±20 pts): "), "EMA ", DEFAULT_CONFIG$ema_fast, " vs EMA ", DEFAULT_CONFIG$ema_slow, " relative to EMA ", DEFAULT_CONFIG$ema_trend, "."),
          tags$li(tags$strong("RSI Momentum (±15 pts): "), "Wilder RSI(", DEFAULT_CONFIG$rsi_period, ") trend & exhaustion."),
          tags$li(tags$strong("MACD Impulse (±15 pts): "), "Histogram polarity & expansion."),
          tags$li(tags$strong("Opening Range Breakout (±15 pts): "), "Decisive close beyond ", DEFAULT_CONFIG$orb_minutes, "-min ORB high/low."),
          tags$li(tags$strong("Relative Volume (±10 pts): "), "RVOL confirmation >= ", DEFAULT_CONFIG$min_rvol, "x average.")
        )
      )
    ),
    card(
      card_header("03. Risk & Position Sizing Discipline"),
      p("Risk a fixed percentage of equity per trade (default ", DEFAULT_CONFIG$risk_per_trade_pct,
        "%). Stop-loss distance is dynamically scaled to ", DEFAULT_CONFIG$atr_stop_mult,
        "x ATR(14). Scale out 50% at ", DEFAULT_CONFIG$tp1_r_mult,
        "R and move stop to breakeven. Trail remainder toward ", DEFAULT_CONFIG$tp2_r_mult, "R.")
    )
  ),

  nav_panel(
    "RStudio Connect",
    card(
      card_header("Deploy to Posit Connect / RStudio Connect"),
      tags$ol(
        tags$li("Install packages locally: ", tags$code("install.packages(c('shiny','bslib','httr2','jsonlite','TTR','dplyr','tidyr','lubridate','plotly','DT','scales','zoo','rsconnect'))")),
        tags$li("Set environment variables ", tags$code("CONNECT_SERVER"), " and ", tags$code("CONNECT_API_KEY"), " in ", tags$code("~/.Renviron"), "."),
        tags$li("Run ", tags$code("source('deploy.R')"), " to publish directly, or commit ", tags$code("manifest.json"), " for Git-backed Connect deployment.")
      )
    )
  )
)

server <- function(input, output, session) {
  auto_timer <- reactiveTimer(DEFAULT_CONFIG$refresh_seconds * 1000)

  active_config <- reactive({
    cfg <- DEFAULT_CONFIG
    cfg$capital_cad        <- as.numeric(input$capital_cad)
    cfg$risk_per_trade_pct <- as.numeric(input$risk_pct)
    cfg$atr_stop_mult      <- as.numeric(input$atr_stop)
    cfg$tp1_r_mult         <- as.numeric(input$tp1_r)
    cfg$min_rvol           <- as.numeric(input$min_rvol)
    cfg$allow_short        <- isTRUE(input$allow_short)
    cfg
  })

  market_scan <- reactive({
    input$refresh_btn
    auto_timer()
    syms <- req(input$tickers)
    interval <- input$interval
    cfg <- active_config()

    results <- lapply(syms, function(sym) {
      bars <- get_tsx_bars(sym, interval = interval)
      evaluate_ticker(sym, bars, interval = interval, cfg = cfg)
    })
    names(results) <- syms
    results
  })

  summary_df <- reactive({
    dplyr::bind_rows(lapply(market_scan(), function(x) x[["summary"]])) |>
      dplyr::arrange(dplyr::desc(abs(Score)))
  })

  output$session_clock <- renderText({
    paste("Toronto:", format(Sys.time(), "%H:%M:%S %Z", tz = "America/Toronto"))
  })

  output$phase_box <- renderText({ get_tsx_phase() })
  output$buy_count_box <- renderText({ sum(summary_df()$Signal %in% c("Buy", "Strong Buy")) })
  output$sell_count_box <- renderText({ sum(summary_df()$Signal %in% c("Sell", "Strong Sell")) })
  output$feed_status_box <- renderText({
    srcs <- unique(summary_df()$Source)
    if (all(srcs == "live")) "Yahoo Finance Live" else if (any(srcs == "live")) "Mixed Live/Fallback" else "Fallback Demo"
  })

  output$signals_table <- renderDT({
    df <- summary_df()
    datatable(
      df,
      selection = list(mode = "single", selected = 1),
      rownames = FALSE,
      options = list(pageLength = 12, scrollX = TRUE, order = list(list(4, "desc")))
    ) |>
      formatCurrency(c("Price", "Entry", "StopLoss", "Target1", "Target2", "RiskCAD", "VWAP"), currency = "$") |>
      formatStyle(
        "Signal",
        color = styleEqual(
          c("Strong Buy", "Buy", "Hold", "Sell", "Strong Sell"),
          c("#10B981", "#34D399", "#94A3B8", "#F87171", "#EF4444")
        ),
        fontWeight = "600"
      )
  })

  observe({
    df <- summary_df()
    req(nrow(df) > 0)
    make_choices <- function(sub) {
      if (nrow(sub) == 0) return(NULL)
      stats::setNames(
        sub$Symbol,
        sprintf("%s — %s (%+d)", sub$Symbol, sub$Signal, sub$Score)
      )
    }
    buys  <- make_choices(df |> dplyr::filter(Signal %in% c("Strong Buy", "Buy")) |> dplyr::arrange(dplyr::desc(Score)))
    sells <- make_choices(df |> dplyr::filter(Signal %in% c("Strong Sell", "Sell")) |> dplyr::arrange(Score))
    holds <- make_choices(df |> dplyr::filter(Signal == "Hold") |> dplyr::arrange(dplyr::desc(abs(Score))))
    grouped <- Filter(Negate(is.null), list("Buy Signals" = buys, "Sell Signals" = sells, "Hold / Watch" = holds))
    cur <- isolate(input$chart_symbol)
    sel <- if (!is.null(cur) && cur %in% df$Symbol) cur else df$Symbol[1]
    updateSelectInput(session, "chart_symbol", choices = grouped, selected = sel)
  })

  observeEvent(input$signals_table_rows_selected, {
    df <- summary_df()
    sel <- input$signals_table_rows_selected
    if (length(sel) == 1 && sel <= nrow(df)) {
      updateSelectInput(session, "chart_symbol", selected = df$Symbol[sel])
    }
  })

  selected_symbol <- reactive({
    df <- summary_df()
    req(nrow(df) > 0)
    pick <- input$chart_symbol
    if (!is.null(pick) && pick %in% df$Symbol) pick else df$Symbol[1]
  })

  output$chart_title <- renderText({
    paste(selected_symbol(), "— Intraday Price, VWAP, EMA & Execution Levels")
  })

  output$candle_plot <- renderPlotly({
    sym <- req(selected_symbol())
    item <- market_scan()[[sym]]
    req(item)
    bars <- tail(item$bars, 90)
    plan <- item$summary

    p <- plot_ly(
      bars, x = ~label, type = "candlestick",
      open = ~open, high = ~high, low = ~low, close = ~close,
      name = sym,
      increasing = list(line = list(color = "#10B981")),
      decreasing = list(line = list(color = "#EF4444"))
    ) |>
      add_lines(y = ~vwap, name = "VWAP", line = list(color = "#F59E0B", width = 1.6)) |>
      add_lines(y = ~ema_fast, name = paste0("EMA ", DEFAULT_CONFIG$ema_fast), line = list(color = "#38BDF8", width = 1.2)) |>
      add_lines(y = ~ema_slow, name = paste0("EMA ", DEFAULT_CONFIG$ema_slow), line = list(color = "#A78BFA", width = 1.2)) |>
      layout(
        paper_bgcolor = "#0F172A",
        plot_bgcolor = "#0F172A",
        font = list(color = "#CBD5E1"),
        xaxis = list(title = "", rangeslider = list(visible = FALSE), gridcolor = "#1E293B"),
        yaxis = list(title = "Price (CAD)", gridcolor = "#1E293B"),
        shapes = list(
          list(type = "line", x0 = 0, x1 = 1, xref = "paper", y0 = plan$StopLoss, y1 = plan$StopLoss,
               line = list(color = "#EF4444", dash = "dash", width = 1.2)),
          list(type = "line", x0 = 0, x1 = 1, xref = "paper", y0 = plan$Target1, y1 = plan$Target1,
               line = list(color = "#10B981", dash = "dash", width = 1.2))
        )
      )
    p
  })

  output$trade_plan_card <- renderUI({
    sym <- req(selected_symbol())
    plan <- market_scan()[[sym]]$summary
    tagList(
      h4(plan$Signal, " — ", plan$Symbol),
      p(tags$strong("Action: "), plan$Action),
      p(tags$strong("Conviction Score: "), plan$Score, " / 100"),
      hr(),
      p(tags$strong("Entry: "), dollar(plan$Entry)),
      p(tags$strong("Stop Loss: "), dollar(plan$StopLoss)),
      p(tags$strong("Target 1: "), dollar(plan$Target1)),
      p(tags$strong("Target 2: "), dollar(plan$Target2)),
      p(tags$strong("Suggested Shares: "), plan$Shares),
      p(tags$strong("Max Risk (CAD): "), dollar(plan$RiskCAD)),
      hr(),
      p(tags$strong("Entry Window: "), plan$When),
      p(tags$strong("Hard Exit: "), DEFAULT_CONFIG$hard_flatten_time, " ET")
    )
  })
}

shinyApp(ui = ui, server = server)
`;

  const deployR = `# deploy.R
# One-command deployment to Posit Connect / RStudio Connect
# Reads credentials strictly from environment variables (never hardcode keys)

if (!requireNamespace("rsconnect", quietly = TRUE)) {
  install.packages("rsconnect")
}

# Option A: Generate manifest.json for Git-backed Connect deployment
rsconnect::writeManifest(
  appDir = ".",
  appPrimaryDoc = "app.R",
  appMode = "shiny",
  verbose = TRUE
)
message("manifest.json updated successfully.")

# Option B: Direct push to RStudio Connect / Posit Connect
connect_server  <- Sys.getenv("CONNECT_SERVER", unset = "")
connect_api_key <- Sys.getenv("CONNECT_API_KEY", unset = "")
connect_account <- Sys.getenv("CONNECT_ACCOUNT", unset = "quant")

if (nzchar(connect_server) && nzchar(connect_api_key)) {
  rsconnect::connectApiUser(
    server  = connect_server,
    account = connect_account,
    apiKey  = connect_api_key
  )

  rsconnect::deployApp(
    appDir  = ".",
    appName = "mapledesk-tsx-daytrader",
    appTitle = "MapleDesk TSX Day Trading Signals",
    forceUpdate = TRUE,
    launch.browser = FALSE
  )
} else {
  message("To deploy directly, set CONNECT_SERVER and CONNECT_API_KEY in ~/.Renviron and re-run deploy.R.")
}
`;

  const manifestJson = JSON.stringify(
    {
      version: 1,
      locale: 'en_CA',
      platform: '4.4.1',
      metadata: {
        appmode: 'shiny',
        primary_rmd: null,
        primary_html: null,
        content_category: null,
        has_parameters: false,
      },
      packages: {
        shiny: { Source: 'CRAN', Repository: 'CRAN', description: { Package: 'shiny', Version: '1.9.1' } },
        bslib: { Source: 'CRAN', Repository: 'CRAN', description: { Package: 'bslib', Version: '0.8.0' } },
        httr2: { Source: 'CRAN', Repository: 'CRAN', description: { Package: 'httr2', Version: '1.0.5' } },
        jsonlite: { Source: 'CRAN', Repository: 'CRAN', description: { Package: 'jsonlite', Version: '1.8.9' } },
        TTR: { Source: 'CRAN', Repository: 'CRAN', description: { Package: 'TTR', Version: '0.24.4' } },
        dplyr: { Source: 'CRAN', Repository: 'CRAN', description: { Package: 'dplyr', Version: '1.1.4' } },
        tidyr: { Source: 'CRAN', Repository: 'CRAN', description: { Package: 'tidyr', Version: '1.3.1' } },
        tibble: { Source: 'CRAN', Repository: 'CRAN', description: { Package: 'tibble', Version: '3.2.1' } },
        lubridate: { Source: 'CRAN', Repository: 'CRAN', description: { Package: 'lubridate', Version: '1.9.3' } },
        plotly: { Source: 'CRAN', Repository: 'CRAN', description: { Package: 'plotly', Version: '4.10.4' } },
        DT: { Source: 'CRAN', Repository: 'CRAN', description: { Package: 'DT', Version: '0.33' } },
        scales: { Source: 'CRAN', Repository: 'CRAN', description: { Package: 'scales', Version: '1.3.0' } },
        zoo: { Source: 'CRAN', Repository: 'CRAN', description: { Package: 'zoo', Version: '1.8-12' } },
      },
      files: {
        'app.R': {},
        'R/data_feed.R': {},
        'R/indicators.R': {},
        'R/strategy.R': {},
      },
    },
    null,
    2
  );

  const rscignore = `.Rhistory
.RData
.Ruserdata
.Renviron
.git
.gitignore
README.md
Dockerfile
deploy.R
rsconnect/
*.log
`;

  const dockerfile = `FROM rocker/shiny:4.4.1

RUN apt-get update && apt-get install -y --no-install-recommends \\
    libcurl4-openssl-dev libssl-dev libxml2-dev libfontconfig1-dev \\
    libharfbuzz-dev libfribidi-dev libfreetype6-dev libpng-dev \\
    libtiff5-dev libjpeg-dev && \\
    rm -rf /var/lib/apt/lists/*

RUN R -e "install.packages(c('shiny','bslib','httr2','jsonlite','TTR','dplyr','tidyr','tibble','lubridate','plotly','DT','scales','zoo'), repos='https://packagemanager.posit.co/cran/latest')"

COPY . /srv/shiny-server/mapledesk-tsx
EXPOSE 3838

CMD ["/usr/bin/shiny-server"]
`;

  const readme = `# MapleDesk TSX — R Shiny App for Posit Connect / RStudio Connect

Ready-to-deploy Canadian market (TSX/TSXV) day trading signal application.

## Included Files
- \`app.R\` — Responsive \`bslib\` Shiny interface, interactive \`plotly\` candlestick chart with VWAP/EMA/Stop/Target lines, \`DT\` screener table, and auto-refresh timer.
- \`R/data_feed.R\` — Yahoo Finance v8 chart JSON API loader for \`.TO\` tickers with graceful fallback.
- \`R/indicators.R\` — \`TTR\` and \`zoo\` calculations for VWAP (±1σ bands), EMA ${config.emaFast}/${config.emaSlow}/${config.emaTrend}, RSI(${config.rsiPeriod}), MACD(12,26,9), ATR(${config.atrPeriod}), RVOL, and ${config.orbMinutes}-min Opening Range Breakout.
- \`R/strategy.R\` — Multi-factor scoring (-100 to +100), TSX session timing guide, ATR stop/target calculation, and CAD position sizing.
- \`deploy.R\` — Generates \`manifest.json\` and deploys directly to Posit Connect / RStudio Connect.
- \`manifest.json\` — Ready for Git-backed Connect deployment.
- \`.rscignore\` — Excludes local dev/secret files from deployment bundle.
- \`Dockerfile\` — Optional containerized deployment.

## Current Strategy Configuration Embedded
- Account Capital: $${config.capitalCad.toLocaleString('en-CA')} CAD
- Max Risk / Trade: ${config.riskPerTradePct}%
- Watchlist (${config.tickers.length} tickers): ${config.tickers.join(', ')}
- Hard Flatten Time: ${config.hardFlattenTime} ET

## Option 1: Direct Push via \`rsconnect\`
\`\`\`r
# In ~/.Renviron:
# CONNECT_SERVER=https://connect.your-org.ca
# CONNECT_API_KEY=your_posit_connect_api_key

source("deploy.R")
\`\`\`

## Option 2: Git-Backed Deployment on Posit Connect
1. Push this folder to GitHub/GitLab/Bitbucket.
2. In Posit Connect, click **Publish → Import from Git**.
3. Select the repository, branch, and subdirectory containing \`manifest.json\`.
4. Connect automatically installs the exact CRAN packages and hosts the app.

## Disclaimer
Signals are quantitative technical screeners for educational and research purposes only—not investment advice. Always verify live quotes with your Canadian brokerage before placing orders.
`;

  return [
    { path: 'app.R', language: 'r', description: 'Main Shiny UI & reactive server (bslib, plotly, DT)', content: appR },
    { path: 'R/data_feed.R', language: 'r', description: 'Live Yahoo Finance TSX .TO loader with fallback', content: dataFeedR },
    { path: 'R/indicators.R', language: 'r', description: 'VWAP, EMA, RSI, MACD, ATR, RVOL & ORB engine', content: indicatorsR },
    { path: 'R/strategy.R', language: 'r', description: 'Composite signal scorer, timing & risk sizing', content: strategyR },
    { path: 'deploy.R', language: 'r', description: 'RStudio / Posit Connect publisher & manifest script', content: deployR },
    { path: 'manifest.json', language: 'json', description: 'Git-backed Posit Connect deployment manifest', content: manifestJson },
    { path: '.rscignore', language: 'text', description: 'Excludes secrets & local files from Connect bundle', content: rscignore },
    { path: 'Dockerfile', language: 'dockerfile', description: 'Optional Rocker Shiny container build', content: dockerfile },
    { path: 'README.md', language: 'markdown', description: 'Step-by-step RStudio Connect deployment guide', content: readme },
  ];
}
